import test from 'node:test'
import assert from 'node:assert/strict'
import {shareTarget} from '../src/share-target.js'

const rooms=[{id:'11',peer:{id:'1',nickname:'小云'}},{id:'12',peer:{id:'2',nickname:'小云'}},{id:'13',type:'GROUP',name:'摄影'},{id:'14',readOnly:true}]
for(const messageType of ['POST_CARD','POSTCARD'])for(const id of ['12','13']){
 test(messageType+' requires selection and retries same target '+id,async()=>{
   let reject
   const sent=[]
   const target=shareTarget(async(path,options)=>{
     if(!options)return {items:rooms}
     sent.push([path,options.data.messageType])
     if(sent.length===1)return new Promise((_,no)=>reject=no)
     return {id:'900'}
   })
   await target.list()
   assert.equal(target.rooms.value.length,3)
   assert.notEqual(target.rooms.value[0].label,target.rooms.value[1].label)
   const send=()=>target.send({messageType})
   assert.equal(await send(),false)
   target.choose('14');assert.equal(await send(),false)
   target.choose(id)
   const first=send()
   target.choose('11');assert.equal(await send(),false)
   reject(Error('模拟失败'));assert.equal(await first,false)
   assert.equal(target.selected.value,id);assert.equal(target.delivered.value,'')
   assert.equal(target.failure.value,'模拟失败')
   assert.equal(await send(),true)
   assert.equal(await send(),false)
   assert.equal(target.selected.value,'')
   assert.match(target.delivered.value,id==='12'?/小云 · 拾光号 2/:/摄影/)
   assert.deepEqual(sent,Array(2).fill(['/chats/conversations/'+id+'/messages',messageType]))
 })
}
