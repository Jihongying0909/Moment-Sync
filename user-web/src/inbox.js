import {ref,computed,watch,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'
import {PeopleSearch} from './people.js'
import {roomName,preview,filterRooms,fetchPages,roomTime} from './inbox-data.js'


export const GroupFace={
 props:['id'],
 setup(props){
  const faces=ref([])
  let version=0,timer
  async function reload(){
   const request=++version
   try{
    const data=await api('/chats/conversations/'+props.id+'/members')
    if(request===version)faces.value=items(data.members||data).slice(0,9).map(row=>row.user||row)
   }catch{if(request===version)faces.value=[]}
  }
  watch(()=>props.id,()=>{faces.value=[];reload()},{immediate:true})
  onMounted(()=>{timer=setInterval(()=>{if(!document.hidden)reload()},60000)})
  onUnmounted(()=>{version++;clearInterval(timer)})
  return {faces}
 },
 template:`<span class="group-grid" aria-label="群聊头像" :class="{small:faces.length<=4,single:faces.length===1}">
 <span v-if="!faces.length">群</span>
 <span v-for="(f,i) in faces" :key="f.id||f.userId||i">{{(f.nickname||'友').slice(0,1)}}<img v-if="f.avatarUrl" :key="f.avatarUrl" :src="$mediaSrc(f.avatarUrl)" @error="$event.target.hidden=true" alt=""></span></span>`
}

export const InboxFace={props:['name','url','group'],template:`<span class="inbox-face" :class="{group}">{{group?'群':(name||'光').slice(0,1)}}<img v-if="url" :key="url" :src="$mediaSrc(url)" @error="$event.target.hidden=true" alt=""></span>`}

export const FriendPicker={
 components:{InboxFace},props:['friends','limit','modelValue'],emits:['update:modelValue'],
 setup(props,{emit}){
  const query=ref('')
  const picked=computed({get:()=>props.modelValue,set:v=>emit('update:modelValue',v)})
  const matches=computed(()=>props.friends.filter(p=>[p.nickname,p.username,p.id].some(v=>String(v||'').toLowerCase().includes(query.value.toLowerCase()))))
  return{query,picked,matches}
 },
 template:`<div class="invite-box"><input type="search" v-model.trim="query" placeholder="搜索好友昵称或拾光号" aria-label="筛选好友">
 <small>已选 {{picked.length}} / {{limit}} 人</small>
 <div class="invite-options"><label v-for="p in matches" :key="p.id"><input type="checkbox" :value="String(p.id)" v-model="picked" :disabled="picked.length>=limit&&!picked.includes(String(p.id))"><inbox-face :url="p.avatarUrl" :name="p.nickname"/>{{p.nickname}} <small>＃{{p.id}}</small></label>
 <p v-if="!matches.length">没有可选好友</p></div></div>`
}
export const Inbox={
 components:{GroupFace,PeopleSearch,InboxFace,FriendPicker},
 props:['current','user','drafts'],emits:['open','direct','sync','removed'],
 setup(props,{emit,expose}){
  const mode=ref('all'),query=ref(''),rooms=ref([]),friends=ref([]),requests=ref([])
  const dialog=ref(''),name=ref(''),chosen=ref([]),error=ref(''),busy=ref(false),pending=ref(true)
  const pins=ref([]),key='moment.pinned.'+props.user.id
  try{const ids=JSON.parse(localStorage.getItem(key));if(Array.isArray(ids))pins.value=ids}catch{}
  function pin(id){
   id=String(id)
   pins.value=pins.value.includes(id)?pins.value.filter(x=>x!==id):[...pins.value,id]
   try{localStorage.setItem(key,JSON.stringify(pins.value))}catch{}
  }
  const filtered=computed(()=>filterRooms(rooms.value,query.value,mode.value,pins.value))
  const contacts=computed(()=>friends.value.filter(f=>[f.nickname,f.username,f.id].some(x=>String(x||'').toLowerCase().includes(query.value.toLowerCase()))))
  const unread=computed(()=>rooms.value.reduce((n,r)=>n+Number(r.unreadCount||0),0))
  let timer,version=0,roster=0
  async function refresh(){
   const v=++version,requested=props.current?.id
   try{
    const data=await fetchPages(api,'/chats/conversations')
    if(v!==version)return
    rooms.value=data
    const active=data.find(r=>r.id===props.current?.id)
    if(active)emit('sync',active)
    else if(requested&&requested===props.current?.id)emit('removed')
   }catch(e){if(v===version)error.value=e.message}
   finally{if(v===version)pending.value=false}
  }
  async function contactsRefresh(){
   const v=++roster
   try{
    const [people,incoming]=await Promise.all([fetchPages(api,'/friends'),fetchPages(api,'/friends/requests?direction=incoming&status=PENDING')])
    if(v===roster){friends.value=people;requests.value=incoming.filter(r=>r.status==='PENDING')}
   }catch(e){if(v===roster)error.value=e.message}
  }
  function reload(){error.value='';refresh();contactsRefresh()}
  async function act(fn){
    if(busy.value)return
    error.value='';busy.value=true
    try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}
  }
  function show(type){
    dialog.value=type;error.value=''
    if(type==='group'){chosen.value=[];name.value=''}
    if(type)contactsRefresh()
  }
  function create(){
    if(!chosen.value.length||!name.value)return
    act(async()=>{
      const c=await api('/chats/conversations',{method:'POST',data:{type:'GROUP',name:name.value,memberIds:chosen.value}})
      dialog.value='';mode.value='all';query.value=''
      emit('open',c);refresh()
    })
  }
  function decide(r,action){
    act(async()=>{
     await api('/friends/requests/'+r.id,{method:'PATCH',data:{action}})
     await contactsRefresh()
    })
  }
  function pick(tab){mode.value=tab;query.value='';if(tab==='contacts')contactsRefresh()}
  watch(()=>props.current?.id,()=>{if(props.current)mode.value='all';refresh()})
  onMounted(()=>{
    reload()
    let tick=0
    timer=setInterval(()=>{if(!document.hidden){refresh();if(++tick%4===0)contactsRefresh()}},8000)
    window.addEventListener('person-change',contactsRefresh)
  })
  onUnmounted(()=>{version++;roster++;clearInterval(timer);window.removeEventListener('person-change',contactsRefresh)})
  expose({refresh})
  return{mode,query,rooms,filtered,friends,contacts,requests,dialog,name,chosen,error,pending,busy,pins,unread,roomName,preview,roomTime,pin,show,pick,reload,create,decide}
 },
 template:`<div class="chat-grid paper inbox" :class="{'room-active':current}">
 <section class="inbox-side" aria-label="会话和通讯录">
 <div class="inbox-top"><h2>消息信箱 <b v-if="unread">{{unread}}</b></h2><button @click="reload" aria-label="刷新信箱" title="刷新信箱">↻</button></div>
 <div class="inbox-actions"><button @click="show('search')">＋ 加好友</button><button @click="show('group')">＋ 发起群聊</button></div>
 <input class="inbox-search" type="search" v-model.trim="query" :placeholder="mode==='contacts'?'搜昵称、拾光号':'搜会话、最近消息'" aria-label="搜索会话或好友">
 <div class="inbox-modes"><button v-for="[id,title] in [['all','消息'],['unread','未读'],['GROUP','群聊'],['contacts','好友']]" :key="id" @click="pick(id)" :aria-pressed="mode===id">{{title}}</button></div>
 <button class="requests-link" v-if="requests.length||mode==='contacts'" @click="show('requests')">新的朋友 <b v-if="requests.length">{{requests.length}}</b><span>›</span></button>
 <p v-if="error&&!dialog" class="inbox-error" role="alert">{{error}}</p>
 <div class="inbox-scroll">
 <template v-if="mode==='contacts'">
 <div v-for="f in contacts" :key="f.id" class="inbox-row">
 <button class="inbox-item" @click="$person(f.id)"><inbox-face :url="f.avatarUrl" :name="f.nickname"/><span><strong>{{f.nickname}}</strong><small>拾光号 {{f.id}}</small></span></button>
 <button class="mini-link" @click="$emit('direct',f)">聊天</button></div>
 <p v-if="!contacts.length&&!pending">没有匹配的好友</p>
 </template>
 <template v-else>
 <div class="inbox-row" :class="{active:current?.id===r.id,pinned:pins.includes(String(r.id))}" v-for="r in filtered" :key="r.id">
 <button class="inbox-item" @click="$emit('open',r)" :aria-pressed="r.id===current?.id">
 <group-face v-if="r.type==='GROUP'" :key="r.id" :id="r.id"/><inbox-face v-else :url="r.peer?.avatarUrl||r.avatarUrl" :name="roomName(r)" :group="r.type==='GROUP'"/>
 <span><strong>{{roomName(r)}}</strong><small>{{drafts[r.id]&&r.id!==current?.id?'[草稿] '+drafts[r.id]:preview(r.lastMessage)}}</small></span>
 <span class="inbox-meta"><time>{{roomTime(r.lastMessageAt)}}</time><b v-if="r.unreadCount">{{r.unreadCount}}</b></span></button>
 <button class="pin-toggle" :aria-pressed="pins.includes(String(r.id))" :aria-label="'置顶会话 '+roomName(r)" title="在本机置顶或取消置顶" @click="pin(r.id)">{{pins.includes(String(r.id))?'★':'☆'}}</button>
 </div>
 <p v-if="!filtered.length">{{pending?'正在加载…':mode==='unread'?'没有未读消息':'没有匹配的会话'}}</p>
 </template>
 <button class="lookup-all" v-if="query" @click="show('search')">全校搜索「{{query}}」 →</button>
 </div></section>
 <slot v-if="current"></slot>
 <section v-else class="inbox-welcome"><div><span aria-hidden="true">✉</span><h2>今天想和谁聊聊？</h2><p>{{friends.length}} 位好友 · {{rooms.length}} 个会话</p>
 <div class="quick-friends"><button v-for="f in friends.slice(0,5)" :key="f.id" @click="$emit('direct',f)"><inbox-face :name="f.nickname" :url="f.avatarUrl"/>{{f.nickname}}</button></div>
 <button class="primary" @click="show('group')">发起群聊</button> <button @click="show('search')">找同学</button></div></section>
 <div v-if="dialog" class="overlay" @click.self="!busy&&show('')" @keydown.esc="!busy&&show('')"><section role="dialog" aria-modal="true" class="paper inbox-dialog" aria-label="信箱操作">
 <button class="close" :disabled="busy" aria-label="关闭" @click="show('')">×</button>
 <h2>{{({group:'发起群聊',search:'找同学',requests:'新的朋友'})[dialog]}}</h2>
 <p class="inbox-error" v-if="error">{{error}}</p>
 <people-search v-if="dialog==='search'" :initial="query" @open="show('');$person($event)"/>
 <form v-else-if="dialog==='group'" @submit.prevent="create"><label>群名称<input v-model.trim="name" maxlength="100" required placeholder="给新群起个名字"></label>
 <friend-picker :friends="friends" :limit="49" v-model="chosen"/><button class="primary" :disabled="busy||!chosen.length||!name">创建群聊（{{chosen.length+1}} 人）</button></form>
 <template v-else><p v-if="!requests.length">暂无待处理的好友申请。</p><div v-for="r in requests" :key="r.id" class="request-row">
 <button class="applicant" @click="show('');$person(r.senderId)"><span class="portrait">{{(r.senderName||'友').slice(0,1)}}<img v-if="r.senderAvatar" :src="$mediaSrc(r.senderAvatar)" @error="$event.target.hidden=true" alt=""></span>
<span><strong>{{r.senderName||'校园同学'}}</strong><small>拾光号 {{r.senderId}}</small></span></button>
<p>{{r.message||'想和你成为好友'}}</p><div class="decision">
 <button class="primary" :disabled="busy" @click="decide(r,'ACCEPT')">接受</button> <button :disabled="busy" @click="decide(r,'REJECT')">拒绝</button></div></div></template>
 </section></div></div>`
}
