import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chatRows} from '../src/chat-rows.js'

const me={id:6,nickname:'Jhy',avatarUrl:'a.jpg'}
const peer={id:'7',nickname:'小云',avatarUrl:'b.jpg'}
test('私聊按发送者 ID 匹配本人和好友头像',()=>{
  const rows=chatRows([{senderId:'6'},{senderId:7}],me,{peer},[])
  assert.deepEqual(rows.map(r=>[r.mine,r.name,r.avatar]),[[true,'Jhy','a.jpg'],[false,'小云','b.jpg']])
})
test('群聊匹配成员，缺失成员不套用好友头像',()=>{
  const rows=chatRows([{senderId:'8'},{senderId:'9'}],me,{type:'GROUP'},[{userId:8,nickname:'阿云'}])
  assert.equal(rows[0].name,'阿云')
  assert.equal(rows[1].avatar,undefined)
})
test('连续消息仅首条、间隔五分钟或跨日时展示时间',()=>{
  const times=['01 23:50','01 23:51','01 23:56','02 00:00']
  const rows=chatRows(times.map(t=>({createdAt:'2026-12-'+t+':00',senderId:7})),me,{peer},[])
  assert.deepEqual(rows.map(r=>r.stamp),['2026-12-01 23:50','','23:56','2026-12-02 00:00'])
})
