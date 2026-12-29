import {ref} from 'vue'
import {recipientLabel} from './recipient-label.js'
import {api,items} from './api.js'

export function shareTarget(request=api) {
  const rooms=ref([]), selected=ref(''), pending=ref(false), fetching=ref(false)
  const failure=ref(''), delivered=ref('')
  let revision=0
  function clear(){
    if(pending.value)return
    revision++
    fetching.value=false
    rooms.value=[]
    selected.value=failure.value=delivered.value=''
  }
  async function list(){
    if(pending.value)return
    clear()
    const id=revision
    fetching.value=true
    try{
      const data=await request('/chats/conversations')
      if(id===revision)rooms.value=items(data).filter(c=>c.id&&!c.readOnly).map(c=>({...c,id:String(c.id),label:recipientLabel(c)}))
    }catch(err){
      if(id===revision)failure.value=err.message||'无法加载会话'
    }finally{if(id===revision)fetching.value=false}
  }
  function choose(value){
    if(pending.value)return
    selected.value=value
    failure.value=delivered.value=''
  }
  async function send(data){
    const room=rooms.value.find(c=>c.id===selected.value)
    if(pending.value||fetching.value||!room)return false
    pending.value=true
    failure.value=delivered.value=''
    try{
      await request('/chats/conversations/'+room.id+'/messages',{method:'POST',data})
      selected.value=''
      delivered.value=room.label
      return true
    }catch(err){
      failure.value=err.message||'发送失败，请重试'
      return false
    }finally{pending.value=false}
  }
  return {rooms,selected,pending,fetching,failure,delivered,clear,list,choose,send}
}
