import {test} from 'node:test'
import assert from 'node:assert/strict'
import {filterRooms,preview,fetchPages} from '../src/inbox-data.js'

const rows=[
 {id:'1',type:'DIRECT',peer:{nickname:'Jhy'},lastMessage:{messageType:'TEXT',content:'图书馆'}},
 {id:'2',type:'GROUP',name:'摄影社',unreadCount:2}
]
test('会话按昵称、末条消息和群名检索，置顶不改变原列表',()=>{
 assert.equal(filterRooms(rows,'jHY','all',[])[0].id,'1')
 assert.equal(filterRooms(rows,'图书','all',[])[0].id,'1')
 assert.equal(filterRooms(rows,'摄影','GROUP',[])[0].id,'2')
 assert.deepEqual(filterRooms(rows,'','unread',[]),[rows[1]])
 assert.deepEqual(filterRooms(rows,'','all',['2']).map(r=>r.id),['2','1'])
 assert.equal(rows[0].id,'1')
})
test('图片和异常明信片预览不泄露原始地址或 JSON',()=>{
 assert.equal(preview({messageType:'IMAGE',content:'file'}),'[图片]')
 assert.equal(preview({messageType:'POSTCARD',content:'{'}),'[校园明信片]')
})
test('跨页读取去重并保留已有查询参数',async()=>{
 const paths=[]
 const result=await fetchPages(async path=>{
  paths.push(path)
  return {total:51,items:paths.length===1?Array.from({length:50},(_,id)=>({id})):[{id:'49'},{id:'50'}]}
 },'/friends?status=PENDING')
 assert.equal(result.length,51)
 assert.equal(paths[1],'/friends?status=PENDING&page=2&pageSize=50')
})
