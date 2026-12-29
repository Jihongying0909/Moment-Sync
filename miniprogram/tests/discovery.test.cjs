const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function page(name, request) {
  let page;
  vm.runInNewContext(fs.readFileSync(require.resolve('../pages/'+name+'/index.js'),'utf8'), {
    require:()=>({getServices:()=>({http:{request},auth:{getUser:()=>({id:"4"})}})}), wx:{showToast(){}},
    Page(def){page=def;}
  });
  page.setData = updates=>Object.assign(page.data,updates);
  return page;
}
test('旧请求晚到不能覆盖新搜索，账号特殊字符按原文传输', async()=>{
  const requests=[];
  const p=page('friends', options=>new Promise(resolve=>requests.push({resolve,...options})));
  p.changeKeyword({detail:{value:'a+b'}});
  const old=p.searchPeople();
  assert.match(requests[0].path,/a%2Bb/);
  p.changeKeyword({detail:{value:'新'}});
  const next=p.searchPeople();
  requests[1].resolve({items:[{id:'9007199254740993'}],hasMore:false});
  await next;
  requests[0].resolve({items:[],hasMore:true});
  await old;
  assert.equal(p.data.results[0].id,'9007199254740993');
  assert.equal(p.data.more,false);
});
test('连续点击只发送一次申请，保留长用户 ID', async()=>{
  const requests=[];
  const p=page('user-profile',async options=>requests.push(options));
  p.setData({profile:{friend:false},userId:'9007199254740993'});
  await Promise.all([p.addFriend(),p.addFriend()]);
  await p.addFriend();
  assert.equal(requests.length,1);
  assert.equal(requests[0].data.receiverId,'9007199254740993');
  assert.equal(p.data.pending,'outgoing');
});

test('翻页失败重试保留第一页与照片墙',async()=>{
  const paths=[];
  const p=page('user-profile',async({path})=>{
    paths.push(path);
    if(paths.length===2)throw Error('断网');
    return {items:[{id:paths.length,author:{id:'5'},visibility:'PUBLIC',imageUrl:'a.jpg'}],total:13};
  });
  p.data.userId='5';
  await p.loadPublic(false);
  await p.loadPublic(true);
  await p.retryPosts();
  assert.equal(paths[1],paths[2]);
  assert.equal(p.data.photos.length,2);
  assert.equal(p.data.posts[0].id,1);
});
test('返回好友搜索保留结果，重复审批只请求一次',async()=>{
  const calls=[];
  const p=page('friends',async o=>{calls.push(o);return {items:[],total:0}});
  p.account='4';
  p.setData({searched:true,results:[{id:'7'}]});
  p.onShow();
  assert.equal(calls.length,0);
  assert.equal(p.data.results.length,1);
  const e={currentTarget:{dataset:{id:'5',action:'ACCEPT'}}};
  await Promise.all([p.handleRequest(e),p.handleRequest(e)]);
  assert.equal(calls.filter(c=>c.method==='PATCH').length,1);
  assert.equal(Object.keys(p.data.busy).length,0);
});
test('旧主页请求晚到不能覆盖新关系',async()=>{
  const pending=[];
  const p=page('user-profile',()=>new Promise(resolve=>pending.push(resolve)));
  p.data.userId='5';
  const first=p.loadProfile(),last=p.loadProfile();
  pending[1]({friend:true,nickname:'新'});
  await last;
  pending[0]({friend:true,nickname:'旧'});
  await first;
  assert.equal(p.data.profile.nickname,'新');
});

test('旧粉丝接口按需补查关注关系，连续翻页复用并去重',async()=>{
  let count=0;
  const p=page('friends',async({path})=>{
    if(path.includes('/following?')){count++;return {items:[{id:'7'}],total:1}}
    return {items:[{id:'7'}],total:51};
  });
  p.data.activeTab='followers';
  await p.loadData();await p.loadMore();
  assert.equal(count,1);
  assert.equal(p.data.followersList.length,1);
  assert.equal(p.data.followersList[0].followed,true);
  assert.equal(p.data.hasNext,false);
});
test('独立锁允许同时处理其他申请，拒绝同一行连点',()=>{
  const p=page('friends',()=>{});
  const lock=id=>p.lockRow({currentTarget:{dataset:{id}}});
  const first=lock('1');
  assert.ok(first);assert.ok(lock('2'));assert.equal(lock('1'),undefined);
  p.unlockRow(first);
  assert.ok(lock('1'));assert.equal(lock('2'),undefined);
});
test('搜索结果跨页去重并只刷新访问过的用户',async()=>{
  const p=page('friends',async({path})=>path.endsWith('/profile')?{friend:true}:
    {items:[{id:'1',friend:false},{id:'2',friend:false}],hasMore:true});
  p.data.keyword='a';
  await p.searchPeople();
  await p.searchPeople({currentTarget:{dataset:{more:1}}});
  await p.refreshPerson('2');
  assert.equal(p.data.results.length,2);
  assert.equal(p.data.results[0].friend,false);
  assert.equal(p.data.results[1].friend,true);
});
test('个人主页翻页限定首次浏览的最大 ID，返回保留图墙',async()=>{
  const paths=[];
  const p=page('user-profile',async({path})=>{
    paths.push(path);
    return {items:[{id:'9007199254740993',visibility:'PUBLIC',author:{id:'5'},imageUrl:'a.jpg'}],total:13};
  });
  p.data.userId='5';p.viewer='4';
  await p.loadPublic(false);await p.loadPublic(true);
  assert.match(paths[1],/maxPostId=9007199254740993/);
  assert.equal(p.data.photos.length,1);
  p.returnFromPost=true;p.data.wall=true;p.onShow();
  assert.equal(paths.length,2);assert.equal(p.data.wall,true);
});
