const {test} = require('node:test');
const assert = require('node:assert/strict');
const {bootstrapHost} = require('../app');
const {createWsClient} = require('../services/ws');
const container = {env: 'test-env', service: 'moment-sync'};
const options = {mode:'cloud',cloudEnv:container.env,cloudService:container.service};
test('云联调版发起健康检查时使用小程序云调用', async () => {
  let last;
  const wx={cloud:{init(){},callContainer(o){last=o;o.success({statusCode:200,data:{code:0,data:{database:'UP'}}})}}};
  const host=bootstrapHost({wx,...options});
  assert.equal(host.cloudReady,true);
  assert.equal((await host.http.request({path:'/health',authRequired:false})).database,'UP');
  assert.equal(last.path,'/api/health');
  assert.equal(last.header['X-WX-SERVICE'],container.service);
  assert.equal(last.config.env,container.env);
});
test('云托管异步连接、首帧认证与退出', async () => {
  const sent=[]; let open,msg,opts;
  const task={onOpen(fn){open=fn},onMessage(fn){msg=fn},send({data}){sent.push(JSON.parse(data))},onClose(){},onError(){},close(){}};
  const wx={cloud:{init(){},connectContainer(o){opts=o;return Promise.resolve({socketTask:task})}}};
  const {ws}=bootstrapHost({wx,...options,auth:{getToken:()=> 'unit-test',bind(){}}});
  try {
    assert.equal(ws.connect(),true);await Promise.resolve();
    assert.deepEqual(opts,{config:{env:container.env},service:container.service,path:'/ws/chat'});
    open();assert.equal(sent[0].type,'AUTH');assert.equal(sent[0].token,'unit-test');
    msg({data:JSON.stringify({type:'AUTH_OK'})});
    assert.equal(ws.getStatus().connected,true);
  } finally {ws.disconnect()}
});
test('退出后才完成的云连接立即关闭', async () => {
  let done;let closed=false;
  const ws=createWsClient({container,auth:{getToken:()=> 'unit-test'},wx:{cloud:{connectContainer(){return new Promise(r=>{done=r})}}}});
  ws.connect();ws.disconnect();
  done({socketTask:{close(){closed=true}}}); await Promise.resolve();
  assert.equal(closed,true);assert.equal(ws.getStatus().state,'closed');
});
test('34 张校园图均解析到联调项目内的真实文件',t=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const root=path.resolve(__dirname,'../..');
 const output=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wechat-test-'));
 t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
 const {prepareMiniapp}=require('../../deploy/wechat/prepare.cjs');
 const mini=prepareMiniapp(output,{WX_APP_ID:'wx0123456789abcdef',WX_ENV_ID:container.env,WX_SERVICE:container.service});
 const env=require(path.join(mini,'config/env.js')).resolveEnv({storage:{getStorageSync:()=> 'http'}});
 assert.equal(env.mode,'cloud');
 assert.equal(env.cloudEnv,container.env);
 assert.equal(env.apiBaseUrl,'/api');
 assert.equal(env.wsBaseUrl,'/ws/chat');
 const scenery=require('../services/scenery');
 const images=fs.readdirSync(path.join(root,'uploads/scenery')).filter(n=>/^(map-|szu-(?:yh|lh)-)/.test(n));
 assert.equal(images.length,34);
 for(const file of images) {
  const url=scenery.resolveAssetUrl('/uploads/scenery/'+file,'/api');
  assert.ok(url.startsWith('/modules/scenery/maps/')||url.startsWith('/assets/scenery/'));
  const data=fs.readFileSync(mini+url);
  if(file.endsWith('.webp')) {
    assert.equal(url,'/assets/scenery/'+file.slice(0,-5)+'.jpg');
    assert.equal(data.readUInt16BE(0),0xffd8);
  } else assert.ok(data.equals(fs.readFileSync(path.join(root,'uploads/scenery',file))));
 }
 const realPhotos=fs.readdirSync(path.join(root,'uploads/scenery')).filter(n=>/^(szu-real-|buddy-photo-)/.test(n));
 assert.ok(realPhotos.length>=112);
 for(const file of realPhotos) {
  const url=scenery.resolveAssetUrl('/uploads/scenery/'+file,'/api');
  assert.ok(url.startsWith('/modules/post/demo/')||url.startsWith('/modules/social/demo/'));
  assert.equal(fs.readFileSync(mini+url).readUInt16BE(0),0xffd8);
 }
});
test('轮询同步会话摘要，离开页面后停止，过期结果不覆盖通知列表',async()=>{
  const vm=require('node:vm')
  const source=require('node:fs').readFileSync(require.resolve('../modules/chat/pages/inbox/index.js'),'utf8')
  let poll, page, pending=[]
  const host={ws:{onStatus(){},onMessage(){},onPoll(fn){poll=fn;return ()=>{poll=null}}},
    auth:{isAuthenticated:()=>true},http:{request:({path})=>new Promise(resolve=>pending.push({path,resolve}))}}
  vm.runInNewContext(source,{Page(p){page=p},require:()=>({getServices:()=>host})})
  page.setData=obj=>Object.assign(page.data,obj)
  page.onLoad()
  page.data.authenticated=true
  page._visible=true
  const first=poll()
  assert.equal(page.data.loading,false)
  assert.equal(pending[0].path,'/chats/conversations')
  pending.shift().resolve([{id:1,lastMessage:'测试',unreadCount:2}])
  await first
  assert.equal(page.data.conversations[0].lastMessage,'测试')
  assert.equal(page.data.conversations[0].unreadCount,2)
  const second=poll()
  page.data.activeTab='notifications'
  const fresh=page.loadActiveList()
  pending.pop().resolve([{id:2,title:'新评论'}])
  await fresh
  pending.shift().resolve([{id:1,lastMessage:'旧数据'}])
  await second
  assert.equal(page.data.notifications[0].title,'新评论')
  page.onHide()
  await poll()
  assert.equal(pending.length,0)
  page.onUnload()
  assert.equal(poll,null)
})
test('分片上传限制请求体、按序传输并保留 POST 签名地址',async()=>{
 const {createHttpClient}=require('../services/request');
 const data=Buffer.alloc(786432,25).toString('base64');
 const sent=[];
 const wx={
   getImageInfo(o){o.success({width:500,height:500,type:'jpg'})},
   getFileSystemManager(){return {
    getFileInfo(o){o.success({size:786432})},
    readFile(o){o.success({data})}
   }},
   cloud:{callContainer(o){
     sent.push(o);
     const finished=o.data.index===o.data.count-1;
     o.success({statusCode:200,data:{code:0,data:finished?{imageUrl:'test.jpg?ticket=abc'}:null}});
   }}
 };
 const http=createHttpClient({wx,mode:'cloud',baseUrl:'/api',cloudEnv:container.env,cloudService:container.service,auth:{getToken:()=>'mock'}});
 assert.equal(await http.uploadImage('local.jpg','file','POST'),'test.jpg?ticket=abc');
 assert.equal(sent.length,12);
 sent.forEach((r,i)=>{
   assert.equal(r.path,'/api/cloud-images/segment');
   assert.equal(r.data.index,i);
   assert.equal(r.data.purpose,'POST');
   assert.equal(r.header.Authorization,'Bearer mock');
   assert.equal(r.data.uploadId,sent[0].data.uploadId);
   assert(Buffer.byteLength(JSON.stringify(r.data))<100*1024);
 });
 assert.equal(sent.map(o=>o.data.data).join(''),data);
});
