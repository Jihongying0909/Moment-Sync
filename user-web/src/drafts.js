import {ref,watch,onMounted,onBeforeUnmount} from 'vue'

export function draftKey({user,post,capsule,spot,initialDate}) {
  if(!user?.id||post)return ''
  return JSON.stringify([String(user.id),capsule?'capsule':initialDate?'day-'+initialDate:'post',spot?.circleId?'circle':'spot',String(spot?.circleId||spot?.id||'')])
}
let dbPromise
export function accessDraft(key,action,value){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open('moment-web-notebook',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  }).catch(err=>{dbPromise=null;throw err})
  return dbPromise.then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',action==='get'?'readonly':'readwrite')
    const store=tx.objectStore('drafts')
    const req=action==='put'?store.put(value,key):store[action](key)
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  }))
}
export function useDraft(props,form,files,isCapsule){
  const status=ref(''),ready=ref(!draftKey(props))
  let key,timer,dirty=false,done=false,alive=true,revision=0
  function flush(){
    clearTimeout(timer)
    if(!key||!dirty||done)return
    dirty=false
    const current=++revision
    const fields=JSON.parse(JSON.stringify(form.value))
    const data={fields,files:[...files.value],capsule:isCapsule.value}
    const empty=!fields.title&&!fields.content&&!data.files.length&&!fields.media.length&&!fields.unlockAt
    return accessDraft(key,empty?'delete':'put',data).then(()=>{
      if(current===revision)status.value=empty?'':'草稿已保存到本机'
    }).catch(()=>{if(current===revision){dirty=true;status.value='本机草稿保存失败，请在离开前备份内容'}})
  }
  async function clear(){
    done=true;revision++;clearTimeout(timer)
    if(key)await accessDraft(key,'delete').catch(()=>{status.value='未能清除本机草稿'})
  }
  onMounted(async()=>{
    key=draftKey(props)
    if(!key)return
    try{
      const saved=await accessDraft(key,'get')
      if(saved&&alive){
        form.value={...form.value,...saved.fields}
        files.value=saved.files;isCapsule.value=saved.capsule
        status.value='已恢复上次的本机草稿'
      }
    }catch{key='';status.value='浏览器无法使用本机草稿，离开前请备份内容'}
    finally{ready.value=true}
    if(alive)window.addEventListener('pagehide',flush)
  })
  watch([form,files,isCapsule],()=>{
    if(!ready.value||!key||done)return
    dirty=true;clearTimeout(timer);timer=setTimeout(flush,350)
  },{deep:true,flush:'sync'})
  onBeforeUnmount(()=>{alive=false;window.removeEventListener('pagehide',flush);flush()})
  return {status,ready,clear}
}
