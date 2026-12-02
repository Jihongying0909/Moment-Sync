// Executes the actual WeChat page/client modules against an isolated LOCAL backend.
// Creates disposable accounts and content. Never point it at a shared team database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.MOMENT_SMOKE_BASE_URL;
if (!base || !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) {
  throw new Error('Set MOMENT_SMOKE_BASE_URL to an isolated localhost backend /api URL');
}
let token = '', user;
async function request(pathname, method = 'GET', body) {
  const url = new URL(base + pathname);
  if (method === 'GET' && body) Object.entries(body).forEach(([key,value]) => url.searchParams.set(key,value));
  const response = await fetch(url, { method, headers: { 'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {}) }, body: method === 'GET' || body === undefined ? undefined : JSON.stringify(body) });
  const envelope = await response.json();
  if (!response.ok || envelope.code !== 0) { const error = new Error(envelope.message); error.code=envelope.code; throw error; }
  return envelope.data;
}
function transport(options) {
  let url = new URL(options.url);
  if (options.method === 'GET' && options.data) Object.entries(options.data).forEach(([key,value]) => url.searchParams.set(key,value));
  fetch(url, {method:options.method,headers:options.header,body:options.method==='GET'||options.data===undefined?undefined:JSON.stringify(options.data)})
    .then(async response => options.success({statusCode:response.status,data:await response.json()})).catch(options.fail);
}
const uploads = [];
function upload(options) {
  uploads.push(options.filePath);
  const video=options.filePath.endsWith('.mp4');
  const form = new FormData(); form.append(options.name,new Blob([fs.readFileSync(options.filePath)],{type:video?'video/mp4':'image/png'}),video?'video.mp4':'image.png');
  Object.entries(options.formData || {}).forEach(([key,value]) => form.append(key,value));
  fetch(options.url,{method:'POST',headers:options.header,body:form}).then(async response=>options.success({statusCode:response.status,data:await response.text()})).catch(options.fail);
}
async function main() {
  const suffix = Date.now().toString(36);
  const registered = await request('/auth/register','POST',{username:'lzh_'+suffix,password:'local-smoke-'+suffix,nickname:'联调账号'});
  token=registered.token;user=registered.user;
  let route='';
  global.wx={ showToast(){}, removeStorageSync(){}, setStorageSync(){}, navigateTo(options){route=options.url;options.success?.();}, reLaunch(options){route=options.url;options.success?.();} };
  let definition;global.Page=value=>{definition=value;};
  const api=require('../miniprogram/modules/post/services/client');
  const search=require('../miniprogram/modules/search-comment/services/client');
  const memory=require('../miniprogram/modules/memory/services/client');
  api.configure({baseUrl:base,getToken:()=>token,request:transport,upload,openHome:()=>{route='home';return true;}});
  search.configure({baseUrl:base,getToken:()=>token,request:transport});
  memory.configure({request:({path,method,data})=>request(path,method,data),getUser:()=>user});
  require('../miniprogram/modules/post/pages/publish/index');
  const page=Object.assign({},definition,{data:structuredClone(definition.data),setData(patch){Object.assign(this.data,patch);}});
  const fixture=name=>path.resolve(__dirname,'../backend/src/test/resources',name);
  Object.assign(page.data,{title:'HTTP 多媒体回忆',content:'真实客户端发布与编辑',visibility:'PRIVATE',eventDate:'2020-05-06',media:[{url:fixture('one-frame.png'),type:'IMAGE'},{url:fixture('one-frame.mp4'),type:'VIDEO'}]});
  let created=await page.onSubmit();assert.ok(created?.id,page.data.error);assert.equal(uploads.length,2);assert.equal(created.media.length,2);
  let detail=await api.getPostV2(created.id);assert.deepEqual(detail.media.map(m=>m.type),['IMAGE','VIDEO']);
  const range=await fetch(detail.videoUrl,{headers:{Range:'bytes=0-15'}});assert.equal(range.status,206);
  page._generation=0;page.data.mode='edit';page.data.postId=created.id;await page.loadPost(created.id);page.data.title='编辑完成';await page.onSubmit();assert.equal(page.data.status,'success',page.data.error);assert.equal(uploads.length,2,'remote media must not be uploaded again');
  detail=await api.getPostV2(created.id);assert.equal(detail.title,'编辑完成');
  const filtered=await search.advancedSearch({eventStartDate:'2020-05-01',eventEndDate:'2020-05-31',mediaType:'VIDEO',sortBy:'rating'});assert.ok(filtered.items.some(p=>p.id===created.id));
  const empty=await search.advancedSearch({eventStartDate:'2021-01-01'});assert.ok(!empty.items.some(p=>p.id===created.id));
  const timeline=await memory.getTimeline({year:2020});assert.equal(timeline.groups.flatMap(g=>g.items).length,1);
  const report=await memory.getAnnualReport(2020);assert.equal(report.postCount,1);assert.equal(report.imageCount,1);assert.equal(report.videoCount,1);
  const second=await api.createPost({title:'第二篇',content:'编排测试',visibility:'PRIVATE'});
  const story=await memory.createStory({title:'确认保存的故事',visibility:'PRIVATE',postIds:[created.id]});assert.equal(story.posts.length,1);assert.equal(story.canEdit,true);
  await memory.addStoryPost(story.id,second.id,0);assert.equal((await memory.getStory(story.id)).posts[0].id,second.id);
  await memory.removeStoryPost(story.id,second.id);await api.deletePost(second.id);
  await memory.updateStory(story.id,{title:'改过的故事',visibility:'PRIVATE',postIds:[created.id]});assert.equal((await memory.getStory(story.id)).title,'改过的故事');
  await memory.deleteStory(story.id);await assert.rejects(memory.getStory(story.id));
  page.data.mode='create';page.data.postId='';page.data.title='给未来';page.data.media=[];page.data.imagePath='';page.data.isCapsule=true;page.data.unlockAt='2099-01-01 00:00:00';page.data.status='idle';
  const capsule=await page.onSubmit();assert.ok(capsule?.locked,page.data.error);await new Promise(r=>setImmediate(r));assert.equal(route,'/modules/memory/pages/capsules/index');
  await assert.rejects(api.getPostV2(capsule.id),error=>error.code===40303);
  assert.equal((await memory.listCapsules()).lockedCount,1);assert.equal((await memory.getTimeline({year:2020})).groups.flatMap(g=>g.items).length,1);
  await api.deletePost(capsule.id);await api.deletePost(created.id);
  console.log(JSON.stringify({result:'PASS',checks:['actual publish page with image+MP4','edit preserves remote media','HTTP Range 206','date search adapter','timeline and annual report','story confirm save/edit/delete','capsule redirect and lock','delete'],uploads:uploads.length}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
