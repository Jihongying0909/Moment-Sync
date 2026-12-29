const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
const source=fs.readFileSync(path.resolve(__dirname,'../modules/scenery/pages/postcard/index.js'),'utf8')
for(const id of ['12','13'])test('postcard explicit choice and locked retry '+id,async()=>{
  let page,reject
  const sent=[]
  const rooms=[{id:'11',title:'小云 · 拾光号 1'},{id:'12',title:'小云 · 拾光号 2'},{id:'13',title:'群聊 · 摄影 · #13'}]
  const scenery={listConversationsForShare:async()=>rooms,sendPostcardToConversation(cid){
    sent.push(cid)
    if(sent.length===1)return new Promise((_,no)=>reject=no)
    return Promise.resolve({})
  }}
  vm.runInNewContext(source,{Page:p=>page=p,require:()=>({getServices:()=>({scenery})})})
  page.setData=o=>Object.assign(page.data,o)
  page.ensureSavedPostcard=async()=>{}
  page.setData({spot:{id:'7'},savedPostcard:{id:'9'}})
  const pick=id=>page.chooseRoom({currentTarget:{dataset:{id}}})
  await page.onOpenSharePanel();await page.onSendToConversation()
  assert.deepEqual(sent,[])
  pick(id);const first=page.onSendToConversation()
  pick('11');page.onCloseSharePanel();await page.onSendToConversation()
  reject(Error('模拟失败'));await first
  assert.equal(page.data.sharePanelOpen,true)
  assert.equal(page.data.selectedRoom.id,id)
  assert.equal(page.data.sentConversationId,'')
  assert.equal(page.data.shareError,'模拟失败')
  await page.onSendToConversation();await page.onSendToConversation()
  assert.deepEqual(sent,[id,id])
  assert.equal(page.data.sentConversationId,id)
  assert.equal(page.data.selectedRoom.title,rooms.find(r=>r.id===id).title)
})
