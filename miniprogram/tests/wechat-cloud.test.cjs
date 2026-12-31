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
 const buddyPhotos=fs.readdirSync(path.join(root,'uploads/scenery')).filter(n=>/^buddy-photo-/.test(n));
 assert.ok(buddyPhotos.length>=16);
 for(const file of buddyPhotos) {
  const url=scenery.resolveAssetUrl('/uploads/scenery/'+file,'/api');
  assert.ok(url.startsWith('/modules/social/demo/'));
  assert.equal(fs.readFileSync(mini+url).readUInt16BE(0),0xffd8);
 }
 const avatars=fs.readdirSync(path.join(root,'uploads/scenery')).filter(n=>/^avatar-/.test(n));
 assert.ok(avatars.length>=14);
 for(const file of avatars) {
  const url=scenery.resolveAssetUrl('/uploads/scenery/'+file,'/api');
  assert.ok(url.startsWith('/assets/demo/'));
  assert.equal(fs.readFileSync(mini+url).readUInt16BE(0),0xffd8);
 }
 // 主包与各分包严格控制在微信 2MB 限制以内，且禁止主包跨分包引用 /modules/agent/demo/
 const subs=['modules/scenery/','modules/memory/','modules/agent/'];
 const pkgBytes={MAIN:0,'modules/scenery/':0,'modules/memory/':0,'modules/agent/':0};
 const walk=(dir)=>{
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   const full=path.join(dir,entry.name);
   if(entry.isDirectory()) walk(full);
   else {
    const rel=path.relative(mini,full).replace(/\\/g,'/');
    const sub=subs.find(s=>rel.startsWith(s));
    pkgBytes[sub||'MAIN']+=fs.statSync(full).size;
   }
  }
 };
 walk(mini);
 for(const [pkg,bytes] of Object.entries(pkgBytes)){
  assert.ok(bytes < 2*1024*1024, `${pkg} exceeds 2MB WeChat limit: ${bytes} bytes`);
 }
 assert.equal(fs.existsSync(path.join(mini,'modules/agent/demo')), false);
});

test('云端校园演示图走微批合并与本地磁盘永久缓存，私有图限并发且重试会清缓存', async () => {
 const images = require('../services/cloud-images');
 const disk = new Map();
 const reqs = [];
 const prevWx = global.wx;
 const prevGetApp = global.getApp;
 const prevGetCurrentPages = global.getCurrentPages;
 let inFlight = 0;
 let maxInFlight = 0;
 global.wx = {
  env: { USER_DATA_PATH: '/mock-user-data' },
  getFileSystemManager() {
   return {
    accessSync(p) { if (!disk.has(p)) throw new Error('ENOENT'); },
    writeFile({ filePath, data, success }) { disk.set(filePath, data); success && success(); },
    unlink({ filePath, success }) { disk.delete(filePath); success && success(); },
    readdirSync() { return []; }
   };
  }
 };
 global.getCurrentPages = () => [{ route: 'modules/post/pages/home/index' }];
 const services = {
  env: { mode: 'cloud', apiBaseUrl: '/api' },
  auth: { isAuthenticated: () => true },
  http: {
   async request(opts) {
    reqs.push(opts);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 15));
    inFlight -= 1;
    if (opts.path === '/cloud-images/scenery-batch') {
     const items = {};
     for (const n of opts.data.names) {
      items[n] = { base64: Buffer.from('img-' + n).toString('base64'), ext: 'jpg' };
     }
     return { items, remaining: [] };
    }
    return { base64: Buffer.from('priv-' + opts.path).toString('base64'), more: false };
   }
  }
 };
 global.getApp = () => ({ globalData: { services } });
 try {
  // 1. 同屏 4 张非内置演示图自动合并成 1 次 scenery-batch 请求
  const p = await Promise.all([
   images.resolve('/uploads/scenery/szu-real-01.webp'),
   images.resolve('/uploads/scenery/szu-real-02.webp'),
   images.resolve('/uploads/scenery/spot-inner-01.webp'),
   images.resolve('/uploads/scenery/demo-photo-01.webp')
  ]);
  assert.equal(p[0], '/mock-user-data/ms-scenery-szu-real-01.jpg');
  assert.equal(reqs.filter(r => r.path === '/cloud-images/scenery-batch').length, 1);

  // 2. 再次读取直接命中缓存，不再发任何请求
  const before = reqs.length;
  assert.equal(await images.resolve('/uploads/scenery/szu-real-01.webp'), '/mock-user-data/ms-scenery-szu-real-01.jpg');
  assert.equal(reqs.length, before);

  // 3. invalidate 后重新拉取
  images.invalidate('/uploads/scenery/szu-real-01.webp');
  assert.equal(await images.resolve('/uploads/scenery/szu-real-01.webp'), '/mock-user-data/ms-scenery-szu-real-01.jpg');
  assert.equal(reqs.length, before + 1);

  // 4. 8 张私有上传图并发下载被限制在 <= 6 路
  const privJobs = [];
  for (let i = 1; i <= 8; i += 1) {
   const id = `00000000-0000-4000-8000-00000000000${i}.jpg`;
   privJobs.push(images.resolve(`/api/files/images/${id}`, true));
  }
  await Promise.all(privJobs);
  assert.ok(maxInFlight <= 6, `Expected max concurrency <= 6, got ${maxInFlight}`);

  // 5. preview() 点击已缓存图片立刻复用缓存弹窗，不因同组未就绪图片卡死
  let previewArgs = null;
  global.wx.previewImage = (opts) => { previewArgs = opts; return Promise.resolve(); };
  await images.preview({
   current: '/uploads/scenery/szu-real-01.webp',
   urls: ['/uploads/scenery/szu-real-01.webp', '/uploads/scenery/szu-real-02.webp']
  });
  assert.ok(previewArgs && previewArgs.current === '/mock-user-data/ms-scenery-szu-real-01.jpg');
  assert.equal(previewArgs.urls.length, 2);
 } finally {
  images.clear();
  global.wx = prevWx;
  global.getApp = prevGetApp;
  global.getCurrentPages = prevGetCurrentPages;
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

test('云端视频通过 wx.cloud.uploadFile 直传对象存储并返回 cloud:// 地址', async () => {
 const { createHttpClient } = require('../services/request');
 let captured = null;
 const mockWx = {
   getFileSystemManager: () => ({
     getFileInfo: ({ success }) => success({ size: 8 * 1024 * 1024 })
   }),
   cloud: {
     uploadFile(opts) {
       captured = opts;
       opts.success({ fileID: 'cloud://prod-env.7072-prod-env/' + opts.cloudPath });
     }
   }
 };
 const http = createHttpClient({
   wx: mockWx, mode: 'cloud', baseUrl: '/api',
   cloudEnv: container.env, cloudService: container.service,
   auth: { getToken: () => 'mock' }
 });
 const res = await new Promise(resolve => http.rawUpload({
   url: '/api/files/videos',
   filePath: 'wxfile://tmp_clip.mp4',
   header: { Authorization: 'Bearer mock' },
   success: resolve
 }));
 assert.equal(res.statusCode, 200);
 assert.equal(res.data.code, 0);
 assert.ok(/^cloud:\/\/prod-env\.7072-prod-env\/videos\/[\w-]+\.mp4$/.test(res.data.data.url));
 assert.equal(captured.config.env, container.env);
});
