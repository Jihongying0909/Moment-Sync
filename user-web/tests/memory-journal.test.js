import {test} from 'node:test'
import assert from 'node:assert/strict'
import {awards,byDay,monthGrid,trail} from '../src/journal.js'
import {feed} from '../src/friend-feed.js'
import {draftKey} from '../src/drafts.js'

const posts=[
 {eventDate:'2026-01-01',id:4,scenerySpotId:'3',commentCount:2},
 {eventDate:'2025-12-31',id:3,scenerySpotId:'7'},
 {eventDate:'2025-12-31',id:2,scenerySpotId:3},
 {createdAt:'2025-12-30 12:00:00',id:1,scenerySpotId:7}
]
test('周一开始，闰年及六周月历完整',()=>{
 assert.equal(monthGrid('2024-02').filter(Boolean).length,29)
 assert.equal(monthGrid('2026-03').length,42)
 assert.equal(monthGrid('2026-03')[6],'2026-03-01')
 assert.equal(byDay(posts).get('2025-12-31').length,2)
})
test('足迹按首次记录排序，合并重访但保留每篇印记',()=>{
 const path=trail(posts,[{id:'3'},{id:7}])
 assert.deepEqual(path.map(s=>s.visits.map(p=>p.id)),[[1,3],[2,4]])
 assert.equal(trail(posts,[]).length,0)
})
test('跨年连续打卡按天统计，重复地点只算一次',()=>{
 assert.deepEqual(awards(posts).map(a=>a[3]),[4,3,0,2,2,2])
 assert.ok(awards([]).every(a=>a[3]===0))
})
test('补记不同日期的草稿不互相覆盖',()=>{
 const user={id:3}
 assert.notEqual(draftKey({user,initialDate:'2026-01-01'}),draftKey({user}))
})
test('旧后端分页过滤好友动态，保留筛选和结果顺序',async()=>{
 const api=async url=>{
  if(url.includes('tab=friends'))throw Error('未知首页分栏')
  if(url.startsWith('/friends'))return {items:[{id:7}],total:1}
  const q=new URL(url,'http://localhost').searchParams
  assert.equal(q.get('keyword'),'花')
  const start=(Number(q.get('page'))-1)*50
  return {total:100,items:Array.from({length:50},(_,i)=>({id:start+i,author:{id:i%2?'7':'8'}}))}
 }
 const cache={}
 for(let page=1;page<=3;page++){
  const result=await feed(api,'?tab=friends&keyword=花&pageSize=20&page='+page,cache)
  assert.equal(result.items.length,page===3?10:20)
  assert.equal(result.items[0].id,(page-1)*40+1)
  assert.ok(result.items.every(p=>p.author.id==='7'))
 }
})
test('权限和网络错误不可转为普通动态',async()=>{
 await assert.rejects(feed(async()=>{throw Error('会话已失效')},'?tab=friends&page=1&pageSize=20',{}),/会话已失效/)
})
