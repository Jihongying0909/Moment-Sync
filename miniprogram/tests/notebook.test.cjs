const test=require('node:test')
const assert=require('node:assert/strict')
const {localStats,archivePage}=require('../utils/notebook')

test('streak through yesterday, duplicate entries count once',()=>{
 const stats=localStats(['2026-02-28','2026-03-01','2026-03-01'].map(eventDate=>({eventDate})),new Date(2026,2,2))
 assert.deepEqual([stats.days,stats.streak,stats.done,stats.months,stats.experience],[2,2,false,2,20])
})
test('legacy archive preserves an empty page cursor and uses it for the next photo',async()=>{
 const request=async path=>{
   if(path.includes('/archive?'))throw Object.assign(Error(),{statusCode:404})
   if(path.endsWith('beforeId=13'))return {items:[{messageType:'IMAGE',createdAt:'2026-03-02 09:00'}]}
   return {items:[{messageType:'TEXT'}],nextBeforeId:'13'}
 }
 const first=await archivePage(request,'/test','images=true','',true)
 assert.equal(first.items.length,0)
 const next=await archivePage(request,'/test','images=true','2026-03-02',true,first.nextBeforeId,first.legacy)
 assert.equal(next.items.length,1)
})
test('access denied never invokes the fallback',async()=>{
 let calls=0
 await assert.rejects(archivePage(async()=>{calls++;throw Object.assign(Error('404'),{statusCode:403})},'/test','images=true','',true))
 assert.equal(calls,1)
})
