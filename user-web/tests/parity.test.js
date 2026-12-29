import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRenderer,h} from 'vue'
import {draftKey} from '../src/drafts.js'
import {mergeRows,followers,PeopleSearch} from '../src/people.js'
import {UserCard} from '../src/user-card.js'
import {PostEditor} from '../src/post-editor.js'

function mount(t,component,props,request){
  const saved=new Map()
  const globals={window:new EventTarget(),sessionStorage:{getItem:()=>null},
    fetch:async (path,options)=>Response.json({code:0,data:await request(path,options)})}
  for(const [key,value] of Object.entries(globals)){
    saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{value,configurable:true})
  }
  let page
  const host=createRenderer({createElement:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}})
  const app=host.createApp({setup(){page=component.setup(props,{emit(){}});return ()=>h('div')}})
  app.mount({})
  t.after(()=>{app.unmount();for(const [key,value] of saved){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}})
  return page
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))

test('翻页保留长 ID 和原顺序，重复项更新',()=>{
  const a='9007199254740992',b='9007199254740993'
  assert.deepEqual(mergeRows([{id:a}],[{id:b},{id:a,friend:true}]),[{id:a,friend:true},{id:b}])
})
test('新版粉丝列表无需额外请求，旧版按页补查',async()=>{
  const rows=[{id:'8',followed:true}]
  assert.equal(await followers(rows,1,()=>assert.fail()),rows)
  const result=await followers([{id:'8'},{id:'9'}],1,async path=>{
    assert.match(path,/users\/1\/following/)
    return {items:[{id:'8'}],total:1}
  })
  assert.deepEqual(result.map(r=>r.followed),[true,false])
})
test('草稿按账号、类别和地点隔离，编辑已有帖子不读写新草稿',()=>{
  const a={user:{id:'1'}}
  const keys=[a,{user:{id:'2'}},{...a,capsule:true},{...a,spot:{id:'1'}},{...a,spot:{circleId:'1'}}].map(draftKey)
  assert.equal(new Set(keys).size,5)
  assert.equal(draftKey({...a,post:{id:'2'}}),'')
  assert.equal(draftKey({}),'')
})
test('特殊关键词原文搜索，过期结果不能覆盖新查询',async t=>{
  const calls=[]
  const panel=mount(t,PeopleSearch,{},path=>new Promise(resolve=>calls.push({path,resolve})))
  panel.term.value='a+b'
  const old=panel.search()
  assert.match(calls[0].path,/a%2Bb/)
  panel.reset();panel.term.value='新'
  const fresh=panel.search()
  calls[1].resolve({items:[{id:'2'}]});await fresh
  calls[0].resolve({items:[{id:'1'}]});await old
  assert.equal(panel.rows.value[0].id,'2')
  window.dispatchEvent(new CustomEvent('person-change',{detail:{id:'2',friend:true}}))
  assert.equal(panel.rows.value[0].friend,true)
})
test('只展示目标作者公开图片，翻页去重，连续点击只申请一次',async t=>{
  const calls=[]
  const person=mount(t,UserCard,{user:{id:'8'},id:'7'},async path=>{
    calls.push(path)
    if(path.endsWith('/profile'))return {friend:false}
    if(path.endsWith('/pending-request'))return 'none'
    if(path.includes('/posts?')){
      const post={id:'33',author:{id:'7'},visibility:'PUBLIC',media:[{type:'IMAGE',url:'yes'}]}
      return {items:[post,{...post,id:'34',visibility:'PRIVATE'},{...post,id:'35',author:{id:'9'}}],total:14}
    }
    return {}
  })
  await tick()
  assert.equal(person.error.value,'')
  await person.loadPosts(true)
  assert.ok(calls.some(p=>p.includes('publicOnly=true')&&p.includes('maxPostId=33')))
  assert.equal(person.posts.value.length,1)
  assert.equal(person.photos.value.length,1)
  await Promise.all([person.friend(),person.friend()])
  assert.equal(person.pending.value,'outgoing')
  assert.equal(calls.filter(p=>p.endsWith('/friends/requests')).length,1)
})
test('发布失败再试不重复上传成功的附件',async t=>{
  let uploads=0,submits=0
  const editor=mount(t,PostEditor,{},async path=>{
    if(path.endsWith('/files/images')){uploads++;return {imageUrl:'/uploads/1.jpg'}}
    if(path.endsWith('/posts')&&++submits===1)throw Error('offline')
    return []
  })
  editor.files.value=[new File(['x'],'one.jpg',{type:'image/jpeg'})]
  await editor.save();await editor.save()
  assert.equal(uploads,1);assert.equal(submits,2);assert.equal(editor.error.value,'')
})

import {Notifications} from '../src/notifications.js'
test('通知分类切换、单条已读防重复与未读数更新',async t=>{
  const calls=[]
  const panel=mount(t,Notifications,{},async path=>{
    calls.push(path)
    if(path.endsWith('unread-count'))return {count:3}
    if(path.endsWith('/read'))return {unreadCount:2}
    return {items:[{id:'71',isRead:false}],total:1}
  })
  await tick()
  await panel.filter('COMMENT')
  assert.ok(calls.some(p=>p.endsWith('&category=COMMENT')))
  const row=panel.rows.value[0]
  await Promise.all([panel.read(row),panel.read(row)])
  assert.equal(calls.filter(p=>p==='/api/notifications/71/read').length,1)
  assert.equal(row.isRead,true)
  assert.equal(panel.count.value,2)
})
