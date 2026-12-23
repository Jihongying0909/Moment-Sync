import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

test('胶囊同时要求事件日期与开启时间，检查通过后才能上传，普通印记日期可空', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({path, body:options.body})
    return Response.json({code:0,data:{}})
  })
  const original = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:()=>null}})
  t.after(() => {
    if (original) Object.defineProperty(globalThis,'sessionStorage',original)
    else delete globalThis.sessionStorage
  })
  const {PostEditor} = await import('../src/post-editor.js')
  let editor
  await renderToString(createSSRApp({
    setup(){
      editor=PostEditor.setup({capsule:true},{emit:()=>{}})
      return ()=>h('div')
    }
  }))
  const {form,files,save,error,isCapsule}=editor
  Object.assign(form.value,{title:'测试',content:'测试',eventDate:'',unlockAt:'2099-01-02T10:00'})
  files.value=[new Blob(['sample'],{type:'image/png'})]
  await save()
  assert.match(error.value,/事件日期/)
  assert.equal(requests.length,0)
  Object.assign(form.value,{eventDate:'2026-01-01',unlockAt:''})
  await save()
  assert.match(error.value,/开启时间/)
  assert.equal(requests.length,0)
  files.value=[]
  form.value.unlockAt='2099-01-02T10:00'
  await save()
  assert.equal(error.value,'')
  assert.equal(requests[0].path,'/api/posts')
  const capsule=JSON.parse(requests[0].body)
  assert.equal(capsule.eventDate,'2026-01-01')
  assert.equal(capsule.unlockAt,'2099-01-02 10:00:00')
  assert.equal(capsule.visibility,'PRIVATE')
  isCapsule.value=false
  form.value.eventDate=''
  await save()
  assert.equal(error.value,'')
  assert.equal(requests.length,2)
  assert.equal(JSON.parse(requests[1].body).unlockAt,undefined)
})
