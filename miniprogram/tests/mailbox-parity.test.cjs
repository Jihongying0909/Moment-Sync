const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
function load(name,services={},wx={}){
  const app={chatDrafts:{'6:a':'晚霞'}}
  let page
  const filename=path.join(__dirname,'../modules',name,'index.js')
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{
    require:()=>({getServices:()=>services}),Page:p=>page=p,getApp:()=>app,wx,
    setTimeout:()=>1,clearTimeout:()=>{}
  })
  page.setData=(data,cb)=>{Object.assign(page.data,data);if(cb)cb()}
  return page
}
test('信箱置顶、未读和草稿按用户隔离',()=>{
  const store={}
  const p=load('chat/pages/inbox',{}, {getStorageSync:k=>store[k],setStorageSync:(k,v)=>store[k]=v})
  p.account='6'
  p.data.conversations=[{id:'a',title:'甲',lastMessage:'你好'},{id:'b',title:'乙',lastMessage:'早上好',unreadCount:1}]
  p.togglePin({currentTarget:{dataset:{id:'b'}}})
  assert.equal(p.data.visibleRooms[0].id,'b')
  p.searchRooms({detail:{value:'晚霞'}})
  assert.equal(p.data.visibleRooms[0].id,'a')
  p.account='7'
  p.filterRooms()
  assert.equal(p.data.visibleRooms.length,0)
  p.searchRooms({detail:{value:''}})
  assert.equal(p.data.visibleRooms[0].id,'a')
  p.pickMode({currentTarget:{dataset:{mode:'unread'}}})
  assert.equal(p.data.visibleRooms.length,1)
})
test('查记录可按发送人和类型定位',()=>{
 const p=load('chat/pages/room')
 p.data.memberNames={'9':'小云'}
 p.data.messages=[{id:'11',messageType:'IMAGE',senderId:'9'},{id:'12',messageType:'TEXT',text:'早安',senderId:'9'}]
 p.recordInput({detail:{value:'小云'}})
 assert.equal(p.data.hits.length,2)
 p.recordType({detail:{value:'2'}})
 assert.equal(p.data.hits.length,1)
 p.jumpRecord({currentTarget:{dataset:{id:p.data.hits[0].id}}})
 assert.equal(p.data.scrollIntoView,'msg-11')
})
test('聊天输入允许超长草稿，表情按码点计数，只有发送时限制 2000 字',async()=>{
 const sent=[], notices=[]
 const p=load('chat/pages/room',{}, {showToast:o=>notices.push(o.title)})
 p.dispatchSend=async msg=>{sent.push(msg.content);return true}
 const body='字'.repeat(1999)+'😊'
 p.onInput({detail:{value:body.slice(0,1999)}})
 p.addFace({currentTarget:{dataset:{face:'😊'}}})
 assert.equal(p.data.inputText,body)
 assert.equal(p.data.messageLength,2000)
 p.addFace({currentTarget:{dataset:{face:'丙'}}})
 assert.equal(p.data.messageLength,2001)
 await p.onSend()
 assert.equal(sent.length,0)
 assert.equal(p.data.inputText,body+'丙')
 assert.match(notices[0],/分开发送/)
 p.onInput({detail:{value:body}})
 await p.onSend()
 assert.deepEqual(sent,[body])
 assert.equal(p.data.messageLength,0)
})
test('引用、换行和去除首尾空格后的正文一起计数，取消引用立即恢复',async()=>{
 const p=load('chat/pages/room',{}, {showActionSheet:o=>o.success({tapIndex:1}),showToast:()=>{}})
 p.data.messages=[{text:'好'}]
 p.onInput({detail:{value:'  '+'文'.repeat(1997)+'  '}})
 p.textActions({currentTarget:{dataset:{index:0}}})
 assert.equal(p.data.messageLength,2001)
 p.dispatchSend=async()=>assert.fail('超长消息不应提交')
 await p.onSend()
 p.cancelQuote()
 assert.equal(p.data.messageLength,1997)
})
test('从本地恢复超长草稿不会截掉末尾的表情，多行输入仍可增长至三行',()=>{
 const body='字'.repeat(1999)+'😊结束'
 const p=load('chat/pages/room',{auth:{getUser:()=>({id:6})}},{getStorageSync:()=>body})
 p.initWebSocket=()=>{}
 p.loadHistory=()=>{}
 p.onLoad({id:'b'})
 assert.equal(p.data.inputText,body)
 assert.equal(p.data.messageLength,2002)
 p.onInputLineChange({detail:{lineCount:20}})
 assert.equal(p.data.inputHeight,152)
 const view=fs.readFileSync(path.join(__dirname,'../modules/chat/pages/room/index.wxml'),'utf8')
 assert.match(view,/<textarea[^>]*maxlength="-1"/)
 assert.match(view,/disabled="[^"]*messageLength > messageLimit/)
})
test('跨页好友去重，筛选不丢失勾选',async()=>{
 const more=require('../modules/chat/more-friends')
 const rows=await more({request:async()=>({items:[{id:'2'},{id:'3'}],total:51})},{items:[{id:'1'},{id:'2'}],total:51})
 assert.equal(rows.length,3)
 const p=load('chat/pages/group-create')
 p.data.friends=rows.map(r=>({...r,nickname:'同学'+r.id}))
 p.toggleFriend({currentTarget:{dataset:{id:'1'}}})
 p.filterFriends({detail:{value:'同学2'}})
 assert.ok(p.data.friends[0].hidden && p.data.friends[0].selected)
})
test('选择印记确认后才会发送，长 ID 不失真',async()=>{
 let sent,modal
 const id='9223372036854775806'
 const p=load('chat/pages/room',{http:{request:async()=>({items:[{id,title:'荷花'}],total:11})}},{showModal:m=>modal=m})
 p.sendPostCard=v=>sent=v
 await p.listSharePosts()
 assert.equal(p.data.shareMore,true)
 p.selectPost({currentTarget:{dataset:{id}}})
 modal.success({confirm:false})
 assert.equal(sent,undefined)
 modal.success({confirm:true})
 assert.equal(sent,id)
})
test('年度手账连点不跳页，反向翻页方向正确',()=>{
 const p=load('memory/pages/annual-report')
 p.onNextSlide();p.onNextSlide()
 assert.equal(p.data.currentSlide,1)
 p.finishSlide();p.onPrevSlide()
 assert.equal(p.data.currentSlide,0)
 assert.equal(p.data.backward,true)
})
