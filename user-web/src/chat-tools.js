import {ref,computed,onMounted} from 'vue'
import {api,items} from './api.js'
import {FriendPicker,InboxFace} from './inbox.js'
import {fetchPages} from './inbox-data.js'

export const ChatTools={
 components:{FriendPicker,InboxFace},props:['conversation','user'],emits:['sent','left','members','changed','emoji'],
 setup(props,{emit,expose}){
 const opened=ref(false),members=ref([]),friends=ref([]),chosen=ref([]),name=ref(''),busy=ref(false),error=ref(''),posts=ref([]),postId=ref(''),emoji=ref(false),sharing=ref(false)
 const owner=computed(()=>String(props.user.id)===String(props.conversation.ownerId))
 const available=computed(()=>friends.value.filter(f=>!members.value.some(m=>m.userId===String(f.id))))
 const base='/chats/conversations/'+props.conversation.id+'/members'
 async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
 async function load(){
   const m=await api(base)
   members.value=items(m).map(x=>({...x,...x.user,userId:String(x.user?.id||x.userId||x.id)}))
   emit('members',members.value)
 }
 function settings(){
   opened.value=true;chosen.value=[];name.value=props.conversation.name||''
   run(async()=>{await load();friends.value=await fetchPages(api,'/friends')})
 }
 async function change(method,suffix='',data){
   if(method==='DELETE'&&!confirm(suffix?'确定移出这位成员？':'确认退出群聊？退出后将无法继续查看这个会话。'))return
   await run(async()=>{
     await api(base+suffix,{method,data})
     if(method==='DELETE'&&!suffix){emit('left');return}
     chosen.value=[]
     emit('changed')
     await load()
     if(method==='PATCH')opened.value=false
   })
 }
 expose({settings})
 onMounted(()=>run(load))
 async function upload(event){
   const file=event.target.files[0]
   if(!file)return
   await run(async()=>{
     const body=new FormData()
     body.append('file',file)
     const r=await api('/files/images',{method:'POST',data:body})
     await api(`/chats/conversations/${props.conversation.id}/messages`,{method:'POST',data:{messageType:'IMAGE',content:r.imageUrl||r.url||r}})
     emit('sent')
   })
   event.target.value=''
 }
 async function listPosts(){
   sharing.value=!sharing.value
   postId.value=''
   if(!sharing.value)return
   await run(async()=>{posts.value=items(await api('/posts?pageSize=20'))})
 }
 async function share(pickedId){
   const targetId=pickedId||postId.value
   if(!targetId)return
   await run(async()=>{
     await api(`/chats/conversations/${props.conversation.id}/messages`,{method:'POST',data:{messageType:'POST_CARD',refPostId:targetId}})
     postId.value=''
     posts.value=[]
     sharing.value=false
     emit('sent')
   })
 }
 return{opened,members,chosen,name,busy,error,posts,postId,change,upload,listPosts,share,emoji,sharing,owner,available}
 },template:`<section class="chat-tools">
 <div v-if="!conversation.readOnly" class="tabs">
 <button type="button" :aria-expanded="emoji" @click="emoji=!emoji">☺ 表情</button>
 <label class="file-button">▧ 图片<input type="file" accept="image/*" @change="upload" :disabled="busy"></label>
 <button type="button" @click="listPosts" :disabled="busy">{{sharing?'收起分享':'↗ 分享印记'}}</button>
 </div>
 <div class="emoji-tray" v-if="emoji"><button type="button" v-for="e in ['😊','😂','🥹','🥳','🤔','😴','😭','🤗','👍','👏','🙌','💪','❤️','🌷','🍀','☀️','🌙','📷','✨','🎓']" :key="e" @click="$emit('emoji',e);emoji=false">{{e}}</button></div>
 <p v-if="error&&!opened" class="inbox-error" role="alert">{{error}}</p>
 <div v-if="sharing&&posts.length" class="share-card-tray" role="list" aria-label="选择要转发的校园印记">
   <button type="button" class="share-pick-card" v-for="p in posts" :key="p.id" :disabled="busy" @click="share(p.id)">
     <img v-if="p.coverUrl||p.imageUrl||p.media?.[0]?.url" :src="$feedPreview(p.coverUrl||p.imageUrl||p.media?.[0]?.url)" alt="" loading="lazy">
     <div v-else class="share-pick-fallback">{{(p.mood||'拾光')+' · 笔记'}}</div>
     <div class="share-pick-body">
       <strong>{{p.title||'校园印记'}}</strong>
       <small>{{p.author?.nickname?'@'+p.author.nickname:'我的印记'}} · 点击转发 ↗</small>
     </div>
   </button>
 </div>
 <small v-else-if="sharing&&!busy">暂无可分享的印记</small>
 <div v-if="opened" class="overlay" @keydown.esc="opened=false" @click.self="opened=false"><section class="paper inbox-dialog" role="dialog" aria-label="群聊设置">
 <button class="close" @click="opened=false" aria-label="关闭">×</button>
 <h2>群聊设置 · {{members.length}} 人</h2><p class="inbox-error" v-if="error">{{error}}</p>
 <form v-if="owner" @submit.prevent="change('PATCH','',{name})" class="name-change"><input aria-label="群名称" v-model.trim="name" maxlength="100" required><button :disabled="busy||!name">保存群名</button></form>
 <details v-if="members.length<50"><summary>＋ 邀请好友进群</summary>
 <friend-picker :friends="available" :limit="50-members.length" v-model="chosen"/><button class="primary" :disabled="busy||!chosen.length" @click="change('POST','',{userIds:chosen})">邀请 {{chosen.length}} 人</button></details>
 <div class="group-member" v-for="m in members" :key="m.userId">
 <button @click="opened=false;$person(m.userId)"><inbox-face :name="m.nickname" :url="m.avatarUrl"/>{{m.nickname||m.userId}}</button>
 <small v-if="m.role==='OWNER'">群主</small>
 <button v-else-if="owner" :disabled="busy" @click="change('DELETE','/'+m.userId)">移出</button></div>
 <button class="leave-room" :disabled="busy" @click="change('DELETE')">退出群聊</button></section></div>
 </section>`}
export function postcard(content){try{return JSON.parse(content||'{}')}catch{return {}}}
