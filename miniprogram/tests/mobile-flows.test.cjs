const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {createRequire}=require('node:module');
function load(name,{wx={},services={},api={}}={}){
  const file=require.resolve('../modules/'+name+'/index.js');
  const local=createRequire(file);
  let page;
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{
    Page:p=>page=p,wx,setTimeout,clearTimeout,
    getApp:()=>({globalData:{services}}),
    require:key=>key.endsWith('/app')?{getServices:()=>services}:key==='../../services/client'?api:local(key)
  });
  page.setData=function(data,done){Object.assign(this.data,data);if(done)done()};
  return page;
}
test('草稿仅恢复到原账号，正文无标题也能恢复，编辑成功不删除新稿',()=>{
  const saved=new Map();
  const wx={getStorageSync:k=>saved.get(k),setStorageSync:(k,v)=>saved.set(k,v),removeStorageSync:k=>saved.delete(k)};
  function editor(id){
    const p=load('post/pages/publish',{wx,services:{auth:{getUser:()=>({id})},env:{mode:'cloud'}}});
    p.loadConfig=p.loadSpotOptions=()=>{};
    p.onLoad({});
    return p;
  }
  const a=editor('9007199254740992');
  a.data.content='只写了正文';a.onHide();
  assert.equal(a.data.imageOnly,true);
  assert.equal(editor('9007199254740993').data.content,'');
  const b=editor('9007199254740992');
  assert.equal(b.data.content,'只写了正文');
  b.data.mode='edit';b.clearDraft();assert.equal(saved.size,1);
  b.data.mode='create';b.clearDraft();assert.equal(saved.size,0);
});
test('媒体失败后只补传未成功项，发布顺序不变',async()=>{
  const calls=[];let posted;
  const api={uploadMedia:async path=>{
    calls.push(path);
    if(calls.length===2)throw Error('模拟断网');
    return {url:'/api/files/'+path.split('/').pop()};
  },createPost:async payload=>{posted=payload;return {id:'5'}}};
  const p=load('post/pages/publish',{api});
  p.returnAfterPublish=()=>Promise.resolve();p.showSuccessToast=()=>{};
  p.setData({title:'校园',content:'今天',media:['a','b','c'].map(name=>({path:'http://tmp/'+name,type:'IMAGE'}))});
  await p.onSubmit();
  assert.equal(p.data.failedMedia,2);assert.equal(p.data.uploadDone,1);assert.equal(posted,undefined);
  await p.onSubmit();
  assert.deepEqual(calls,['http://tmp/a','http://tmp/b','http://tmp/b','http://tmp/c']);
  assert.deepEqual(Array.from(posted.media,m=>m.url),['/api/files/a','/api/files/b','/api/files/c']);
});
test('地图只显示自己的已盖章地点，切换后清除原点位',()=>{
  const p=load('scenery/pages/album');
  p.allSpots=[{id:'1',stamped:true,stampedAt:'2026-10-01'},{id:'2',stamped:false}];
  p.filterVisits({currentTarget:{dataset:{visits:'visited'}}});
  assert.equal(p.data.spots.length,1);assert.equal(p.data.selectedSpot.id,'1');
  p.filterVisits({currentTarget:{dataset:{visits:'next'}}});
  assert.equal(p.data.selectedSpot.id,'2');
});
test('已送达的本地消息可以复制和引用，发送失败保留回复',async()=>{
  let copied,choice=0,body;
  const p=load('chat/pages/room',{wx:{showActionSheet:o=>o.success({tapIndex:choice}),setClipboardData:o=>copied=o.data}});
  p.setData({messages:[{text:'你好',localKey:'local',sendState:'sent'}],inputText:'早上好'});
  const event={currentTarget:{dataset:{index:0}}};
  p.textActions(event);assert.equal(copied,'你好');
  choice=1;p.textActions(event);
  p.dispatchSend=async m=>{body=m.content;return false};
  await p.onSend();assert.equal(body,'「你好」\n早上好');assert.equal(p.data.quote,'你好');
  p.dispatchSend=async()=>true;await p.onSend();assert.equal(p.data.quote,'');
});

test('草稿图片只复制一次，恢复后删除图片会清理副本',async()=>{
  const files=new Set(), saved=new Map();
  const fs={accessSync:p=>{if(!files.has(p))throw Error()},mkdirSync:p=>files.add(p),
    copyFile:({destPath,success})=>{files.add(destPath);success()},unlinkSync:p=>files.delete(p),
    readdirSync:p=>[...files].filter(x=>x.startsWith(p+'/')).map(x=>x.slice(p.length+1))};
  const wx={env:{USER_DATA_PATH:'http://usr'},getFileSystemManager:()=>fs,
    getStorageSync:k=>saved.get(k),setStorageSync:(k,v)=>saved.set(k,v),removeStorageSync:k=>saved.delete(k)};
  const editor=()=>{const p=load('post/pages/publish',{wx});p._draftKey='moment_sync_post_draft:4';return p};
  const p=editor();
  p.data.media=[{path:'http://tmp/a.png',type:'IMAGE'}];
  await p.saveDraft();
  const path=saved.get(p._draftKey).media[0].path;
  assert.ok(path.startsWith('http://usr/post-draft-4/'));
  await p.saveDraft();
  assert.ok(files.has(path));
  const q=editor();q.restoreDraft();
  assert.equal(q.data.media[0].path,path);
  q.data.content='保留正文';q.data.media=[];await q.saveDraft();
  assert.equal(files.has(path),false);
  saved.set(p._draftKey,{content:'正文',media:[{path,type:'IMAGE'}]});
  q.restoreDraft();
  assert.equal(q.data.media.length,0);
  assert.match(q.data.draftWarning,/失效/);
  assert.equal(q.data.content,'正文');
});

test('异步复制未结束时清空草稿，复制回调不会复活已删除内容',async()=>{
  let complete,stored;
  const fs={accessSync(){},copyFile:options=>{complete=options.success},readdirSync:()=>[]};
  const wx={env:{USER_DATA_PATH:'wxfile://usr'},getFileSystemManager:()=>fs,
    getStorageSync:()=>stored,setStorageSync:(key,value)=>stored=value,removeStorageSync:()=>stored=null};
  const p=load('post/pages/publish',{wx});
  p._draftKey='moment_sync_post_draft:4';
  p.data.media=[{path:'wxfile://tmp/a.png',type:'IMAGE'}];
  const saving=p.saveDraft();
  p.clearDraft();
  complete();await saving;
  assert.equal(stored,null);
});
