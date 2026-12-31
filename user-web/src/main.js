import {UserCard} from './user-card.js'
import {mergeRows} from './people.js'
import './people.css'
import './reader.css'
const people=ref([])
function showPerson(id){
  if(id)people.value.push(String(id))
}
import { mediaSrc } from './media.js'
import {FeedBar} from './feed-bar.js'
import {PostDetail} from './post-detail.js'
import {createApp,ref,computed,onMounted,onUnmounted,watch,nextTick} from 'vue'
import {api,items} from './api.js'
import {PostActions} from './post-actions.js'
import {ChatTools,postcard} from './chat-tools.js'
import {PostEditor} from './post-editor.js'
import './style.css'
import './brand.css'
import './polish.css'
import './workflow.css'
import './detail.css'
import './journal.css'
import './motion.css'
import './chat.css'
import './layout.css'
import {Inbox} from './inbox.js'
import {preview,roomName} from './inbox-data.js'
import {MailPrint} from './mail.js'
import {feed} from './friend-feed.js'
import {archivePage} from './notebook.js'
import {CameraPal} from './camera.js'
import {Companion} from './companion.js'
import './pal.css'
import './inbox.css'
import './campus-ui.css'
import './social-hub.css'
import {chatRows} from './chat-rows.js'
import {NotebookIcon} from './icons.js'
import {BrandLogo,FeaturePanel} from './features.js'

const app = createApp({components:{Inbox,MailPrint,CameraPal,Companion,UserCard,FeedBar,PostDetail,BrandLogo,FeaturePanel,NotebookIcon,ChatTools,PostEditor,PostActions},setup(){
 const token=ref(sessionStorage.getItem('moment_web_token')||''),user=ref(null),page=ref(location.hash.slice(1)||'home'),rows=ref([]),loading=ref(false),error=ref(''),notice=ref(''),keyword=ref(''),auth=ref({username:'',password:''}),register=ref(false),busy=ref(false),selected=ref(null),comments=ref([]),comment=ref(''),conversation=ref(null),messages=ref([]),text=ref(''),chatState=ref('轮询同步'),agentMessages=ref([]),question=ref(''),draft=ref({title:'',content:'',mood:'',campusLocation:'',visibility:'PUBLIC',tagIds:[]}),image=ref(null),publishSpot=ref(null),memory=ref('timeline')
 const nav=[['home','此刻的光','✦'],['social','同频广场','◎'],['chat','消息信箱','✉'],['scenery','校园风物','❀'],['memory','拾光记忆馆','▤'],['agent','拾光助手','✧'],['profile','我的扉页','○']]
 const title=computed(()=>nav.find(n=>n[0]===page.value)?.[1]||(page.value==='publish'?'写下印记':'校园时光'))
 let friendCache={}
 const publishDate=ref('')
 const feedQuery=ref({}),feedPage=ref(1),feedTotal=ref(0);const older=ref(''),moreHistory=ref(false);let timer,socket,epoch=0
 function go(p){location.hash=p}
 function logout(){closeRoom();drafts.value={};friendCache={};publishDate.value='';feedQuery.value={};palOpen.value=false;question.value='';guideError.value='';thinking.value=false;publishSpot.value=null;agentMessages.value=[];people.value=[];selected.value=null;rows.value=[];sessionStorage.removeItem('moment_web_token');token.value='';user.value=null;conversation.value=null;messages.value=[];socket?.close();clearInterval(timer);epoch++}
 async function run(fn){busy.value=true;error.value='';try{return await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
 async function login(){await run(async()=>{const r=register.value?await api('/auth/register',{method:'POST',data:{...auth.value,nickname:auth.value.username}}):await api('/auth/login',{method:'POST',data:auth.value});sessionStorage.setItem('moment_web_token',r.token);token.value=r.token;auth.value.password='';user.value=await api('/users/me');await load()})}
 const endpoints={home:'/posts',social:'/circles',chat:'/chats/conversations',scenery:'/scenery/spots',profile:'/friends'}
 async function load(append=false){append=append===true;if(!append)feedPage.value=1;const stamp=++epoch;selected.value=null;error.value='';if(!token.value)return;loading.value=true;try{const path=['chat','social','memory','scenery','profile'].includes(page.value)?null:endpoints[page.value];if(path){const query=page.value==='home'?'?'+new URLSearchParams({...feedQuery.value,page:String(feedPage.value),pageSize:'20'}):'';if(!append)friendCache={};const data=page.value==='home'?await feed(api,query,friendCache):await api(path+query);if(stamp===epoch){rows.value=mergeRows(append?rows.value:[],items(data));if(page.value==='home')feedTotal.value=data.total||0;}}if(page.value==='profile')user.value=await api('/users/me')}catch(e){if(stamp===epoch){if(append)feedPage.value=Math.max(1,feedPage.value-1);error.value=e.message}}finally{if(stamp===epoch)loading.value=false}}
 async function openPost(row){
   if(busy.value)return
   const stamp=epoch
   await run(async()=>{const post=await api('/posts/'+row.id);if(stamp===epoch)selected.value=post})
 }
 const cloudHappy=ref(false)
 let cloudTimer
 function greetCloud(){
   cloudHappy.value=true
   clearTimeout(cloudTimer)
   cloudTimer=setTimeout(()=>{cloudHappy.value=false},950)
 }
 function triggerSocialCreate(kind='buddies'){
   window.dispatchEvent(new CustomEvent('social-create',{detail:kind}))
 }
 onUnmounted(()=>clearTimeout(cloudTimer))
 const reacting=ref({}),bursts=ref({})
 async function toggleLike(row){
   if(reacting.value[row.id])return
   const active=row.reactions?.includes('RESONATE')
   reacting.value[row.id]=true
   try{
     await api('/posts/'+row.id+'/reactions'+(active?'?type=RESONATE':''),active?{method:'DELETE'}:{method:'POST',data:{type:'RESONATE'}})
     Object.assign(row,await api('/posts/'+row.id))
     if(!active && row.reactions?.includes('RESONATE'))bursts.value[row.id]=true
   }catch(e){error.value=e.message}
   finally{delete reacting.value[row.id]}
 }
 async function addComment(){await run(async()=>{await api(`/posts/${selected.value.id}/comments`,{method:'POST',data:{content:comment.value}});comment.value='';comments.value=items(await api(`/posts/${selected.value.id}/comments`))})}
 async function publish(){await run(async()=>{let imageUrl;if(image.value){const f=new FormData();f.append('file',image.value);f.append('purpose','POST');const r=await api('/files/images',{method:'POST',data:f});imageUrl=typeof r==='string'?r:r.url||r.imageUrl}await api('/posts',{method:'POST',data:{...draft.value,...(imageUrl?{imageUrl}:{})}});notice.value='印记已写入，手机端刷新即可查看';draft.value={title:'',content:'',mood:'',campusLocation:'',visibility:'PUBLIC',tagIds:[]};image.value=null;go('home')})}
 const archive=ref([]),archiveDay=ref(''),album=ref(false),archiveBusy=ref(false),archiveError=ref(''),cursor=ref('')
 let querySerial=0,legacy=false
 function clearArchive(){
   querySerial++;archive.value=[];archiveDay.value='';album.value=false;cursor.value='';archiveError.value='';archiveBusy.value=false
 }
 async function browseArchive(more=false){
   const serial=++querySerial
   if(!more){archive.value=[];cursor.value=''}
   archiveError.value=''
   if(!conversation.value||(!archiveDay.value&&!album.value)){archiveBusy.value=false;return}
   const params=new URLSearchParams({images:String(album.value)})
   if(archiveDay.value)params.set('day',archiveDay.value)
   if(more&&cursor.value)params.set('beforeId',cursor.value)
   archiveBusy.value=true
   try{
     const res=await archivePage(api,'/chats/conversations/'+conversation.value.id,params,archiveDay.value,album.value,more?cursor.value:'',legacy)
     if(serial!==querySerial)return
     legacy=!!res.legacy;archive.value=archive.value.concat(items(res))
     cursor.value=res.nextBeforeId||''
   }catch(e){if(serial===querySerial)archiveError.value=e.message}
   finally{if(serial===querySerial)archiveBusy.value=false}
 }
 const newBelow=ref(0)
 function jumpLatest(){
   const box=document.querySelector('.messages')
   if(box)box.scrollTop=box.scrollHeight
   newBelow.value=0
   history().catch(()=>{})
 }
 function checkBottom(e){
   const el=e.target
   if(newBelow.value&&el.scrollHeight-el.scrollTop-el.clientHeight<30)jumpLatest()
 }
 function persistDrafts(){
   if(!user.value?.id)return
   try{localStorage.setItem('chat.drafts.'+user.value.id,JSON.stringify(Object.fromEntries(Object.entries(drafts.value).filter(([,text])=>text).slice(-80))))}catch{}
 }
 let saveTimer
 watch(()=>user.value?.id,id=>{
   clearTimeout(saveTimer)
   drafts.value={};agentMessages.value=[]
   if(!id)return
   try{
     const cached=JSON.parse(localStorage.getItem('chat.drafts.'+id))
     if(cached&&typeof cached==='object')drafts.value=Object.fromEntries(Object.entries(cached).filter(([k,v])=>/^\d+$/.test(k)&&typeof v==='string'))
     const history=JSON.parse(localStorage.getItem('pal.history.'+id))
     if(Array.isArray(history))agentMessages.value=history.slice(-40)
   }catch{}
 },{flush:'sync'})
 function saveGuide(){
   if(!user.value?.id)return
   try{localStorage.setItem('pal.history.'+user.value.id,JSON.stringify(agentMessages.value.slice(-40).map(({role,content})=>({role,content}))))}catch{}
 }
 function clearGuide(){if(!thinking.value&&confirm('清除这台设备上当前账号的小拾对话？')){agentMessages.value=[];saveGuide()}}
 window.addEventListener('pagehide',persistDrafts)
 const inbox=ref(null),toolsPanel=ref(null),composer=ref(null),drafts=ref({}),finding=ref(false),searchText=ref(''),messageKind=ref('all'),sending=ref(false),failed=ref('')
 const chatMembers=ref([])
 let chatVersion=0,seen=''
 function closeRoom(){
   persistDrafts();newBelow.value=0
   clearArchive();chatVersion++
   clearInterval(timer)
   socket?.close()
   socket=null
   conversation.value=null
   messages.value=[]
   chatMembers.value=[]
   finding.value=false
   searchText.value=''
   messageKind.value='all'
   failed.value=''
   sending.value=false
   text.value=''
 }
 watch(text,v=>{if(conversation.value){drafts.value[conversation.value.id]=v;clearTimeout(saveTimer);saveTimer=setTimeout(persistDrafts,v?350:0)}},{flush:'sync'})
 function addEmoji(e){
   const el=composer.value
   if(!el)return
   const start=el.selectionStart??text.value.length,end=el.selectionEnd??start
   const next=text.value.slice(0,start)+e+text.value.slice(end)
   if(next.length>2000)return
   text.value=next
   nextTick(()=>{el.focus();el.setSelectionRange(start+e.length,start+e.length)})
 }
 function enterSend(e){
   if(e.shiftKey||e.isComposing||e.keyCode===229)return
   e.preventDefault()
   send()
 }
 const results=computed(()=>bubbles.value.filter(({m,name})=>
   (messageKind.value==='all'||messageKind.value===m.messageType)&&
   (name+' '+preview(m)).toLowerCase().includes(searchText.value.trim().toLowerCase())))
 function jumpMessage(id){
   finding.value=false
   nextTick(()=>{
     const el=document.getElementById('chat-message-'+id)
     el?.scrollIntoView({block:'center'})
     el?.animate?.([{background:'#f5de96'},{background:'transparent'}],{duration:1250})
   })
 }
 const bubbles=computed(()=>chatRows(messages.value,user.value,conversation.value,chatMembers.value))
 async function history(loadOlder=false,followSend=false){if(!conversation.value)return;const id=conversation.value.id,requestVersion=chatVersion;const r=await api('/chats/conversations/'+id+'/messages'+(loadOlder&&older.value?'?beforeId='+encodeURIComponent(older.value):''));if(requestVersion!==chatVersion||conversation.value?.id!==id)return;const firstLoad=!messages.value.length;const next=[...items(r)].reverse()
 const panel=document.querySelector('.messages')
 const previousHeight=panel?.scrollHeight||0
 const nearBottom=!panel||!messages.value.length||previousHeight-panel.scrollTop-panel.clientHeight<72
 const lastId=messages.value.at(-1)?.id
 if(loadOlder){messages.value=[...next,...messages.value];older.value=r.nextBeforeId;moreHistory.value=r.hasMore}else{const map=new Map([...messages.value,...next].map(m=>[String(m.id),m]));messages.value=[...map.values()].sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:1);if(firstLoad){older.value=r.nextBeforeId;moreHistory.value=r.hasMore}const last=next.at(-1);if(last&&last.id!==seen&&!document.hidden&&(nearBottom||followSend)&&!finding.value){await api('/chats/conversations/'+id+'/messages',{method:'PUT',data:{lastReadMessageId:String(last.id)}});if(conversation.value?.id===id){seen=last.id;inbox.value?.refresh()}}}await nextTick()
 if(conversation.value?.id!==id)return
 const box=document.querySelector('.messages')
 if(!box)return
 if(loadOlder){
   if(box===panel)box.scrollTop+=box.scrollHeight-previousHeight
   return
 }
 if(lastId===messages.value.at(-1)?.id)return
 if((nearBottom&&!finding.value)||followSend){box.scrollTop=box.scrollHeight;newBelow.value=0}
 else if(lastId)newBelow.value+=messages.value.filter(m=>BigInt(m.id)>BigInt(lastId)).length
 if(lastId && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   const row=box.querySelector('.message:last-child')
   row?.animate?.([{opacity:0,transform:'translateY(9px) scale(.98)'},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'})
 }}
 async function openChat(row){
   if(page.value!=='chat')return
   closeRoom()
   const version=chatVersion
   older.value='';moreHistory.value=false;seen=''
   conversation.value=row
   text.value=drafts.value[row.id]||''
   chatState.value='连接中'
   const sync=()=>history().then(()=>{
     if(chatVersion===version&&chatState.value==='网络异常，正在重试')chatState.value='轮询同步'
   }).catch(()=>{if(chatVersion===version)chatState.value='网络异常，正在重试'})
   await sync()
   if(version!==chatVersion)return
   timer=setInterval(sync,5000)
   const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws/chat')
   socket=ws
   ws.onopen=()=>{if(socket===ws)ws.send(JSON.stringify({type:'AUTH',token:token.value}))}
   ws.onmessage=e=>{
     if(socket!==ws)return
     try{
       const f=JSON.parse(e.data)
       if(f.type==='AUTH_OK')chatState.value='实时连接'
       if(f.type==='MESSAGE'&&String(f.data?.conversationId)===String(row.id))sync()
       if(['CONVERSATIONS_CHANGED','MESSAGE'].includes(f.type))inbox.value?.refresh()
       if(f.type==='ERROR')chatState.value='轮询同步'
     }catch{chatState.value='轮询同步'}
   }
   ws.onclose=ws.onerror=()=>{if(socket===ws)chatState.value='轮询同步'}
 }
 const quote=ref('')
 let retryText=null
 watch([()=>conversation.value?.id,()=>user.value?.id],()=>{quote.value='';retryText=null})
 function replyTo(name,message){
   if(sending.value)return
   quote.value=Array.from(name+'：'+message).slice(0,100).join('')
   composer.value?.focus()
 }
 async function send(){
   const sentDrafts=drafts.value,typed=text.value.trim(),id=conversation.value?.id,version=chatVersion
   if(!typed||!id||sending.value||conversation.value.readOnly)return
   const content=quote.value?'「'+quote.value+'」\n'+typed:typed
   if(content.length>2000){failed.value='含引用最多 2000 字，请缩短回复';return}
   if(!retryText||retryText.content!==content||retryText.id!==id)
     retryText={id,content,key:'web-'+Date.now()+'-'+Math.random().toString(36).slice(2)}
   const attempt=retryText
   failed.value='';sending.value=true
   try{
     await api('/chats/conversations/'+id+'/messages',{method:'POST',data:{messageType:'TEXT',content,clientMessageId:attempt.key}})
     if(version!==chatVersion){
       if(sentDrafts===drafts.value&&conversation.value?.id!==id&&sentDrafts[id]?.trim()===typed)delete sentDrafts[id]
       return
     }
     if(retryText===attempt){retryText=null;quote.value=''}
     if(text.value.trim()===typed)text.value=''
     inbox.value?.refresh()
     await history(false,true).catch(()=>{if(version===chatVersion)chatState.value='网络异常，正在重试'})
   }catch(e){if(version===chatVersion)failed.value=e.message}
   finally{if(version===chatVersion)sending.value=false}
 }
 async function openConversation(c){if(page.value!=='chat'){go('chat');await new Promise(resolve=>window.addEventListener('hashchange',resolve,{once:true}))}await openChat(c)}
 async function direct(row){if(busy.value)return;people.value=[];selected.value=null;await run(async()=>{const c=await api('/chats/conversations',{method:'POST',data:{type:'DIRECT',userId:String(row.friendId||row.userId||row.id)}});if(page.value!=='chat'){go('chat');await new Promise(resolve=>window.addEventListener('hashchange',resolve,{once:true}))}await openChat(c)})}
 const thinking=ref(false)
 function showLatestReply(){
   nextTick(()=>{const log=document.querySelector('.guide-log');if(log)log.scrollTop=log.scrollHeight})
 }
 const palOpen=ref(false),palTrigger=ref(null),guideInput=ref(null),guideError=ref('')
 function togglePal(){
   palOpen.value=!palOpen.value
   nextTick(()=> (palOpen.value?guideInput:palTrigger).value?.focus({preventScroll:true}))
   if(palOpen.value) showLatestReply()
 }
 async function ask(){
   const q=question.value.trim(),session=token.value
   if(!q||thinking.value)return
   thinking.value=true
   guideError.value=''
   const history=agentMessages.value.slice(-6).map(m=>{
     let text=String(m.content||'')
     if(m.role==='assistant'&&m.result){
       const extra=[]
       if(m.result.posts?.length)extra.push('查到印记：'+m.result.posts.slice(0,5).map(p=>`${p.title}(#${p.id})`).join('、'))
       if(m.result.scenerySpots?.length)extra.push('推荐风物：'+m.result.scenerySpots.map(s=>s.name).join('、'))
       if(m.result.storyDraft?.title)extra.push('已生成草稿：《'+m.result.storyDraft.title+'》')
       if(extra.length)text+=' ['+extra.join('；')+']'
     }
     return {role:m.role==='assistant'?'assistant':'user',content:text.slice(0,900)}
   })
   agentMessages.value.push({role:'user',content:q})
   question.value=''
   showLatestReply()
   try{
     const r=await api('/agent/chat',{method:'POST',data:{message:q,history}})
     if(session===token.value)agentMessages.value.push({role:'assistant',content:r.reply||r.message||r.content||'暂无回复',result:r});if(session===token.value)saveGuide()
   }catch(e){
     if(session!==token.value)return
     agentMessages.value.pop()
     question.value=q
     guideError.value=e.message||'小拾暂时无法回复，请重试'
   }finally{
     if(session===token.value){thinking.value=false;showLatestReply()}
   }
 }
 async function join(row){await run(async()=>{await api(`/circles/${row.id}/members`,{method:'POST'});notice.value='已加入圈子'})}
 async function spot(row){await run(async()=>{selected.value=await api(`/scenery/spots/${row.id}`)})}
 async function confirmStory(m){await run(async()=>{const d=m.result.storyDraft;await api('/stories',{method:'POST',data:{title:d.title,description:d.description,visibility:'PRIVATE',postIds:d.postIds}});m.saved=true;notice.value='已保存为私密故事集'})}
 function hash(){closeRoom();feedQuery.value={};if(location.hash!=='#publish')publishDate.value='';palOpen.value=false;people.value=[];rows.value=[];feedTotal.value=0;page.value=location.hash.slice(1)||'home';if(page.value!=='publish')publishSpot.value=null;keyword.value='';conversation.value=null;clearInterval(timer);socket?.close();load()}
 watch(memory,load)
 function syncPost({detail}){
   const row=rows.value.find(r=>String(r.id)===String(detail.id))
   if(page.value==='home'&&row)Object.assign(row,detail)
 }
 onMounted(()=>window.addEventListener('post-change',syncPost))
 onUnmounted(()=>window.removeEventListener('post-change',syncPost))
 onMounted(async()=>{window.addEventListener('hashchange',hash);window.addEventListener('session-expired',logout);if(token.value){await run(async()=>user.value=await api('/users/me'));await load()}})
 onUnmounted(()=>{clearInterval(timer);socket?.close();window.removeEventListener('hashchange',hash);window.removeEventListener('session-expired',logout)})
 return {triggerSocialCreate,archive,archiveDay,album,archiveBusy,archiveError,cursor,clearArchive,browseArchive,newBelow,jumpLatest,checkBottom,clearGuide,inbox,toolsPanel,composer,drafts,finding,searchText,messageKind,sending,failed,closeRoom,enterSend,addEmoji,results,jumpMessage,preview,roomName,publishDate,palOpen,palTrigger,guideInput,togglePal,guideError,bubbles,chatMembers,thinking,cloudHappy,greetCloud,bursts,toggleLike,reacting,people,openConversation,confirmStory,feedQuery,feedPage,feedTotal,publishSpot,moreHistory,postcard,api,run,token,user,page,rows,loading,error,notice,keyword,auth,register,busy,selected,comments,comment,conversation,messages,text,chatState,agentMessages,question,draft,image,memory,nav,title,go,logout,login,load,openPost,addComment,publish,openChat,history,send,quote,replyTo,direct,ask,join,spot}
},template:`
<div v-if="!token" class="login-shell"><section class="login-intro"><brand-logo/><span class="eyebrow">MOMENT SYNC / 校园时光笔记</span><h1>把日常，<br>写成值得<mark>珍藏</mark>的光。</h1><p>在电脑上继续你的校园故事。<br>同一账号，同一本笔记，同频的人一直都在。</p><div class="welcome-lake" aria-hidden="true"><div class="stamp">拾光<br>同频</div></div></section><form class="paper login-form" @submit.prevent="login"><span class="eyebrow">翻开你的时光本</span><h2>{{register?'注册拾光':'欢迎回来'}}</h2><label>账号<input v-model.trim="auth.username" required autocomplete="username" maxlength="50"></label><label>密码<input v-model="auth.password" required type="password" :autocomplete="register?'new-password':'current-password'"></label><p v-if="error" role="alert" class="error">{{error}}</p><button class="primary" :disabled="busy">{{busy?'正在连接…':register?'注册并登录':'登录进入拾光'}}</button><button type="button" class="link" @click="register=!register">{{register?'已有账号，返回登录':'第一次来？注册一个账号'}}</button><p class="muted">与微信小程序使用同一业务账号</p></form></div>
<div v-else class="shell"><aside><a class="brand" href="#home"><brand-logo/><div><strong>拾光同频</strong><small>校园时光笔记</small></div></a><div class="nav-caption">我的校园手账</div><nav aria-label="主导航"><a v-for="n in nav" :href="'#'+n[0]" :class="{active:page===n[0]}" :aria-current="page===n[0]?'page':undefined"><notebook-icon :name="n[0]"/><div class="nav-copy"><strong>{{n[1]}}</strong><small>{{({home:'CAMPUS MOMENTS',social:'FIND YOUR PEOPLE',chat:'LETTERS & CHATS',scenery:'CAMPUS POSTCARDS',memory:'MEMORY COLLECTION',agent:'YOUR LITTLE GUIDE',profile:'MY NOTEBOOK'})[n[0]]}}</small></div></a></nav><div class="aside-bottom"><button class="my-mini" @click="go('profile')"><span class="portrait"><span>{{(user?.nickname||user?.username||'我').slice(0,1)}}</span><img v-if="user?.avatarUrl" :key="user.avatarUrl" :src="$mediaSrc(user.avatarUrl)" @error="$event.target.hidden=true" alt=""></span><span>{{user?.nickname||user?.username||'校园同学'}}</span></button><button class="link" @click="logout">退出登录</button></div></aside><main :data-page="page" :class="{'profile-page':page==='profile','journal':page==='home'}"><header v-if="!['chat','publish','profile'].includes(page)" :key="page"><span v-if="page==='home'" class="paper-flight" aria-hidden="true"><span class="fold-plane"></span></span><button v-if="page==='home'" type="button" aria-label="和小云朵打招呼" class="sky-pal" :class="{happy:cloudHappy}" @click="greetCloud"><span class="puff"><span class="puff-eyes"></span><span class="puff-smile"></span><span class="puff-cheeks"></span><span class="puff-heart">♥</span></span><span class="sky-star star-one">✦</span><span class="sky-star star-two">✦</span></button><div><span class="eyebrow">{{page==='home'?'拾光同频  /  校园手账':'拾光同频  /  '+title}}</span><h1>{{page==='home'?'此刻的':title}}<mark v-if="page==='home'">光</mark></h1><p class="muted">{{({home:'记录校园里的小事，也与同频的人相遇。',social:'从共同的兴趣出发，找到一起做事的人。',chat:'翻开私信、群聊和最近的来信。',scenery:'沿着地图散步，把喜欢的风景寄出去。',memory:'按时间翻阅印记，重温一起写过的故事。',agent:'找回一段记忆，或为今天的印记找点灵感。',publish:'选一张照片，写下此刻的心情。'})[page]}}</p></div><button v-if="page!=='agent'" class="primary" @click="go('publish')">＋ 写下印记</button></header><p v-if="notice" class="notice" role="status">{{notice}} <button class="link" @click="notice=''">关闭</button></p><p v-if="error" class="error paper" role="alert">{{error}} <button @click="load">重试</button></p>
<feature-panel v-if="user && ['social','profile','memory','scenery'].includes(page)" :page="page" :user="user" @chat="openConversation" @diary="publishDate=$event;go('publish')" @publish="publishSpot=$event;go('publish')" @updated="user=$event" @logout="logout" @direct="direct"/>
<post-editor v-else-if="page==='publish' && user" :key="user.id" :user="user" :spot="publishSpot" :initial-date="publishDate" @saved="notice='印记已保存';publishSpot=null;go('home')" @cancel="go('home')"/>

<template v-else-if="page==='chat'">
<inbox v-if="user" ref="inbox" :current="conversation" :user="user" :drafts="drafts" @open="openChat" @direct="direct" @removed="closeRoom" @sync="conversation=$event">
<section class="chat-room" v-if="conversation">
<div class="chat-heading">
 <button class="room-back" @click="closeRoom" aria-label="返回会话列表">‹</button>
 <button class="room-title" @click="conversation.type==='GROUP'?toolsPanel?.settings():conversation.peer?.id&&$person(conversation.peer.id)">
 <strong>{{roomName(conversation)}}{{conversation.type==='GROUP'?' ('+chatMembers.length+')':''}}</strong><small>{{chatState}}</small></button>
 <button @click="finding=!finding" :aria-pressed="finding">查记录</button>
 <button @click="toolsPanel?.settings()" v-if="conversation.type==='GROUP'">群设置</button>
 <button v-else-if="conversation.peer?.id" @click="$person(conversation.peer.id)">资料</button>
</div>
<section class="record-finder" v-if="finding" @keydown.esc="finding=false">
 <div class="archive-tabs"><button @click="clearArchive()" :aria-pressed="!archiveDay&&!album">会话内查找</button>
 <input type="date" aria-label="按日期查找" v-model="archiveDay" @change="browseArchive()">
 <button @click="album=!album;browseArchive()" :aria-pressed="album">聊天相册</button></div>
 <template v-if="archiveDay||album">
 <p v-if="archiveError" role="alert">{{archiveError}} <button @click="browseArchive()">重试</button></p>
 <small v-else-if="!archiveBusy&&!archive.length&&!cursor">没有匹配的记录</small>
 <section :class="{'archive-grid':album}">
 <article v-for="m in archive" :key="m.id">
 <small>{{m.createdAt}} · {{m.senderId===user.id?'我':chatMembers.find(u=>u.userId===m.senderId)?.nickname||conversation.peer?.nickname||'同学'}}</small>
 <a v-if="m.messageType==='IMAGE'" :href="$mediaSrc(m.content)" target="_blank" rel="noopener"><img :src="$mediaSrc(m.content)" loading="lazy" alt="查看聊天图片"></a>
 <div v-else>{{preview(m)}}</div></article></section>
 <small v-if="archiveBusy">正在查找…</small><button v-else-if="cursor" @click="browseArchive(true)">更早的记录</button>
 </template><template v-else>
 <div><input type="search" v-model="searchText" placeholder="搜索内容或发送人" aria-label="搜索聊天记录"><select v-model="messageKind" aria-label="消息类型"><option value="all">全部类型</option><option value="TEXT">文字</option><option value="IMAGE">图片</option><option value="POSTCARD">明信片</option><option value="POST_CARD">印记</option></select></div>
 <small>已加载 {{messages.length}} 条 · 匹配 {{results.length}} 条</small>
 <button v-if="moreHistory" :disabled="busy" @click="run(()=>history(true))">继续向前查找</button>
 <button class="record-hit" v-for="{m,name} in results.slice().reverse()" :key="m.id" @click="jumpMessage(m.id)"><small>{{name}} · {{m.createdAt}}</small>{{preview(m)}}</button></template>
</section>
<div class="messages" @scroll.passive="checkBottom" role="log" aria-label="聊天记录">
  <button class="earlier" :disabled="busy" v-if="moreHistory" @click="run(()=>history(true))">查看更早消息</button>
  <template v-for="{m,mine,name,avatar,stamp} in bubbles" :key="m.id">
    <time v-if="stamp" class="chat-time" :title="m.createdAt">{{stamp}}</time>
    <article class="message" :id="'chat-message-'+m.id" :class="{self:mine}" :aria-label="name" :title="m.createdAt">
      <button v-if="m.senderId" class="chat-face" :aria-label="'查看'+name+'的资料'" :title="name" @click="$person(m.senderId)">
        <span>{{name.slice(0,1)}}</span>
        <img v-if="avatar" :key="avatar" :src="$mediaSrc(avatar)" alt="" @error="$event.target.hidden=true">
      </button>
      <div class="chat-body">
        <small v-if="!mine && conversation.type==='GROUP'">{{name}}</small>
        <a v-if="m.messageType==='IMAGE'" :href="$mediaSrc(m.content)" target="_blank" rel="noopener"><img class="chat-photo" :src="$mediaSrc(m.content)" alt="聊天图片"></a>
        <mail-print v-else-if="m.messageType==='POSTCARD'&&postcard(m.content)?.imageUrl" :key="m.id" :card="postcard(m.content)"/>
        <template v-else-if="m.messageType==='POST_CARD'">
          <button v-if="m.cardAvailable" type="button" class="xhs-post-card" @click="openPost({id:m.refPostId})">
            <div v-if="m.postCard?.imageUrl" class="xhs-card-cover">
              <img :src="$feedPreview(m.postCard.imageUrl)" alt="" loading="lazy">
              <span v-if="m.postCard?.mediaCount>1" class="xhs-media-badge">共 {{m.postCard.mediaCount}} 图</span>
              <span v-if="m.postCard?.campusLocation" class="xhs-loc-badge">📍 {{m.postCard.campusLocation}}</span>
            </div>
            <div v-else class="xhs-text-cover">
              <span class="xhs-text-mood">{{m.postCard?.mood||'校园手账'}}</span>
              <p>{{m.postCard?.excerpt||m.postCard?.title||'翻开阅读这段校园记录'}}</p>
            </div>
            <div class="xhs-card-body">
              <strong class="xhs-card-title">{{m.postCard?.title||'查看校园印记'}}</strong>
              <p v-if="m.postCard?.excerpt&&m.postCard?.imageUrl" class="xhs-card-excerpt">{{m.postCard.excerpt}}</p>
              <div class="xhs-card-foot">
                <span class="xhs-author">
                  <img v-if="m.postCard?.author?.avatarUrl" :src="$mediaSrc(m.postCard.author.avatarUrl)" alt="" @error="$event.target.hidden=true">
                  <i v-else>{{(m.postCard?.author?.nickname||'拾').slice(0,1)}}</i>
                  <small>{{m.postCard?.author?.nickname||'深大同学'}}</small>
                </span>
                <em class="xhs-brand-pill">拾光笔记 ↗</em>
              </div>
            </div>
          </button>
          <div v-else class="chat-bubble muted">印记暂不可用或已设为私密</div>
        </template>
        <div v-else class="chat-bubble">{{m.messageType==='POSTCARD'?'[校园明信片]':m.content}}</div>
        <button class="reply-action" v-if="m.messageType==='TEXT'&&!conversation.readOnly&&m.content" :disabled="sending" @click="replyTo(name,m.content)">引用</button>
      </div>
    </article>
  </template>
</div>
<button v-if="newBelow" class="latest-strip" @click="finding=false;jumpLatest()">↓ {{newBelow}} 条新消息 · 回到底部</button>
<chat-tools ref="toolsPanel" :key="conversation.id" :conversation="conversation" :user="user" @emoji="addEmoji" @members="chatMembers=$event" @sent="inbox?.refresh();history(false,true).catch(()=>chatState='网络异常，正在重试')" @changed="inbox?.refresh()" @left="closeRoom();inbox?.refresh()"/>
<div v-if="conversation.type==='DIRECT'&&conversation.friend===false&&!conversation.readOnly" class="stranger-tip">
 <span>✉ 临时私聊 · 你们尚未互加好友，最多可向彼此各发送 <strong>1</strong> 条打招呼私信</span>
 <button v-if="conversation.peer?.id" type="button" @click="$person(conversation.peer.id)">查看资料 / 加好友 →</button>
</div>
<div v-if="conversation.readOnly" class="room-readonly">
 <span>{{conversation.type==='DIRECT'&&conversation.friend===false?'✉ 未添加好友最多可对彼此各发 1 条私信，添加好友后即可继续畅聊':'此会话仅可查看历史消息'}}</span>
 <button v-if="conversation.type==='DIRECT'&&conversation.friend===false&&conversation.peer?.id" type="button" class="mini-friend-btn" @click="$person(conversation.peer.id)">＋ 去添加好友</button>
</div>
<form v-else class="compose room-compose" @submit.prevent="send">
 <div v-if="quote" class="quote-preview"><span>{{quote}}</span><button type="button" @click="quote=''" :disabled="sending" aria-label="取消引用">×</button></div>
 <textarea rows="2" ref="composer" v-model="text" :readonly="sending" @keydown.enter="enterSend" @input="failed=''" maxlength="2000" placeholder="写消息，Shift + Enter 换行" aria-label="聊天输入框"></textarea>
 <div><span v-if="failed" role="alert" class="inbox-error">{{failed}}</span><small v-else>{{text.length}} / 2000</small>
 <button class="primary" :disabled="sending||!text.trim()">{{sending?'发送中…':failed?'重试':'发送'}}</button></div></form>
</section></inbox></template>
<template v-else-if="page!=='agent'"><feed-bar v-if="page==='home'" @search="feedQuery=$event;rows=[];load()"/><div v-if="false" class="toolbar"><form @submit.prevent="load"><input v-model="keyword" placeholder="搜索校园里的记忆…"><button :disabled="loading">查找</button></form><span class="muted">校园时光 / 与小程序同步</span></div><div v-if="page==='memory'" class="tabs"><button v-for="m in [['timeline','时光轴'],['stories','故事集'],['capsules','时光胶囊'],['annual-report','年度报告']]" :class="{primary:memory===m[0]}" @click="memory=m[0]">{{m[1]}}</button></div><section v-if="page==='profile'&&user" class="paper profile"><span class="brand-icon">{{(user.nickname||user.username||'光').slice(0,1)}}</span><div><h2>{{user.nickname||user.username}}</h2><p class="muted">@{{user.username}} · 我的校园好友</p></div></section><div v-if="loading&&!rows.length" role="status" class="cards loading-notes" aria-label="正在翻阅校园笔记"><div v-for="i in 2" :key="i" class="paper note-placeholder" aria-hidden="true"><i></i><i></i><i></i></div></div>
<section v-else-if="!rows.length&&!error" class="paper blank-note"><brand-logo/><h2>{{feedQuery.keyword?'没有找到相关印记':'这一页还没有印记'}}</h2><p>{{feedQuery.keyword?'试试更短的关键词，或调整筛选条件。':'用一张照片或一句话，记下今天的校园生活。'}}</p><button v-if="!feedQuery.keyword" class="primary" @click="go('publish')">＋ 写下印记</button></section><div v-else-if="rows.length" :class="['cards',page==='scenery'?'scenery-cards':'']"><article v-for="(r,i) in rows" :key="r.id||i" class="paper card" :class="{'text-entry':!r.coverUrl&&!r.imageUrl}"><button v-if="r.coverUrl||r.imageUrl" class="entry-cover" @click="openPost(r)" :aria-label="'查看印记 '+r.title"><img :src="$feedPreview(r.coverUrl||r.imageUrl)" alt="校园记录" loading="lazy"><span v-if="r.media?.length>1" class="note-count">{{r.media.length}} 项</span></button><button v-if="r.author?.id" class="person-link" @click="$person(r.author.id)"><img v-if="r.author.avatarUrl" :src="$mediaSrc(r.author.avatarUrl)" alt=""><span v-else class="initial">{{r.author.nickname?.slice(0,1)||'光'}}</span>{{r.author.nickname}}</button><span v-else class="eyebrow">{{r.campus==='LIHU'?'丽湖校区':r.campus==='YUEHAI'?'粤海校区':r.author?.nickname||r.authorNickname||'校园拾光'}}</span><span v-if="r.mood" class="note-mood">{{r.mood}}</span><h2><button class="entry-title"  @click="openPost(r)">{{r.title||r.name||r.nickname||r.username||'校园印记'}}</button></h2><p>{{r.content||r.description||r.photoTip||r.summary||'一段值得珍藏的校园时光。'}}</p><div v-if="r.campusLocation||r.tags?.length" class="entry-labels"><span v-if="r.campusLocation">{{r.campusLocation}}</span><span v-for="t in r.tags?.slice(0,3)" :key="t.id"># {{t.name}}</span></div><footer><small class="muted" :title="r.createdAt">{{r.createdAt?.slice(0,16)||r.bloomText||''}}</small><template v-if="page==='home'"><button class="love-control" :class="{'love-pop':bursts[r.id]}" @animationend.self="delete bursts[r.id]" :disabled="reacting[r.id]" :aria-pressed="!!r.reactions?.includes('RESONATE')" @click="toggleLike(r)">{{r.reactions?.includes('RESONATE')?'♥':'♡'}} 点赞 {{r.likeCount??''}}</button><button @click="openPost(r)">评论 {{r.commentCount||0}} →</button></template><button v-if="page==='social'" @click="join(r)" :disabled="busy">加入圈子</button><button v-if="page==='profile'" @click="direct(r)" :disabled="busy">发消息</button><button v-if="page==='scenery'" @click="spot(r)">查看风物</button></footer></article></div><button class="home-up" v-if="page==='home'&&rows.length>6" @click="$event.currentTarget.ownerDocument.defaultView.scrollTo({top:0,behavior:'smooth'})">↑ 回到顶部</button><button class="next-leaf" v-if="page==='home'&&feedPage*20<feedTotal" :disabled="loading" @click="feedPage++;load(true)">{{loading?'正在加载…':'再翻一页'}}<span aria-hidden="true">⌄</span></button></template>
<section v-if="page==='agent'||palOpen" class="paper assistant ai-studio" :class="{'pal-panel':page!=='agent'}" aria-label="拾光助手" @keydown.esc="palOpen&&togglePal()">
<div v-if="palOpen" class="pal-bar"><camera-pal :pose="thinking?'read':'wave'"/><strong>小拾 · AI 助手</strong><a href="#agent">展开 ↗</a><button type="button" aria-label="收起小拾" @click="togglePal">×</button></div>
<div v-else class="studio-head">
  <div class="studio-persona">
    <div class="studio-avatar-badge"><camera-pal :pose="thinking?'read':'wave'"/></div>
    <div>
      <div class="studio-title-row">
        <strong>小拾 · 校园记忆与同频 AI 助手</strong>
        <span class="studio-live-pill"><i></i>{{thinking?'正在翻阅手账…':'记忆库已连线'}}</span>
      </div>
      <small>支持自然语言检索印记、策展主题故事集、推荐当季深大风物与寻找同频伙伴</small>
    </div>
  </div>
  <div class="studio-head-tools">
    <span class="studio-cap-tag">✦ 印记检索</span>
    <span class="studio-cap-tag">▤ 故事策展</span>
    <span class="studio-cap-tag">❀ 风物向导</span>
    <span class="studio-cap-tag">◎ 同频寻友</span>
    <button v-if="agentMessages.length" type="button" class="studio-clear-btn" :disabled="thinking" @click="clearGuide">↺ 清空对话</button>
  </div>
</div>

<div class="guide-log" role="log" aria-label="助手对话">
<div v-if="!agentMessages.length" class="guide-welcome">
  <div class="guide-lake" aria-hidden="true"><camera-pal :pose="thinking?'read':'wave'"/></div>
  <h2>嗨 {{user?.nickname||'同学'}}，今天想翻开哪一页校园记忆？</h2>
  <p class="muted">你可以直接问我某段时期的心情印记、让我帮你把照片编成故事集，或打听深大最近的赏花与撸猫角落。</p>
  <div class="guide-options studio-starter-grid">
    <button type="button" v-for="[icon,label,desc,prompt] in [['☼','回顾近期印记','按关键词或心情检索记录','帮我回顾最近的校园印记'],['▤','策展一本故事集','自动挑选印记生成草稿','把我的印记整理成一个故事集'],['❀','当季风物打卡向导','推荐十二月深大赏花与落日','最近校园里有哪些当季风物？'],['◎','寻找同频共学伙伴','匹配兴趣相投的深大同学','帮我推荐兴趣同频的校园同学']]" :key="label" @click="question=prompt;$refs.guideInput.focus()">
      <span class="starter-icon" aria-hidden="true">{{icon}}</span>
      <span class="starter-copy"><strong>{{label}}</strong><small>{{desc}}</small></span>
    </button>
  </div>
</div>

<article v-for="(m,i) in agentMessages" :key="i" :class="['pal-line',m.role]">
<button v-if="m.role==='user'" class="my-mini" aria-label="我的扉页" @click="palOpen=false;go('profile')"><span class="portrait"><span>{{(user?.nickname||user?.username||'我').slice(0,1)}}</span><img v-if="user?.avatarUrl" :key="user.avatarUrl" :src="$mediaSrc(user.avatarUrl)" @error="$event.target.hidden=true" alt=""></span></button><img v-else class="pal-face" src="/xiaoshi-wave.svg" alt="小拾">
<div :class="['agent-message',m.role]">
  <div class="msg-meta-row">
    <small>{{m.role==='user'?'我':'小拾 · 记忆向导'}}</small>
    <span v-if="m.role!=='user'&&(m.result?.posts?.length||m.result?.similarUsers?.length||m.result?.storyDraft||m.result?.scenerySpots?.length)" class="msg-type-pill">
      {{m.result?.storyDraft?'▤ 故事集策展草稿':m.result?.scenerySpots?.length&&!m.result?.posts?.length?('❀ 当季风物 '+m.result.scenerySpots.length+' 处'):m.result?.posts?.length?('☼ 关联印记 '+m.result.posts.length+' 篇'):('◎ 同频推荐 '+m.result.similarUsers.length+' 人')}}
    </span>
  </div>
  <p>{{m.content}}</p>

  <div v-if="m.result?.posts?.length" class="ai-cards-section">
    <span class="ai-sec-label">☼ 为你找到的相关校园印记</span>
    <div class="ai-post-grid">
      <button type="button" class="ai-post-card" v-for="p in m.result.posts" :key="p.id" @click="palOpen=false;openPost(p)">
        <img v-if="p.coverUrl||p.imageUrl||p.media?.[0]?.url" :src="$feedPreview(p.coverUrl||p.imageUrl||p.media?.[0]?.url)" alt="" loading="lazy">
        <span v-else class="ai-post-fallback">✦</span>
        <div class="ai-post-copy">
          <strong>{{p.title||'未命名印记'}}</strong>
          <small>{{[String(p.eventDate||p.createdAt||'').slice(0,10),p.campusLocation,p.mood].filter(Boolean).join(' · ')||'点击翻阅详情'}}</small>
        </div>
        <em class="ai-card-arrow">↗</em>
      </button>
    </div>
  </div>

  <div v-if="m.result?.scenerySpots?.length" class="ai-cards-section">
    <span class="ai-sec-label">❀ 为你推荐的当季校园风物</span>
    <div class="ai-post-grid">
      <button type="button" class="ai-post-card ai-spot-card" v-for="s in m.result.scenerySpots" :key="s.id" @click="palOpen=false;go('scenery')">
        <img v-if="s.coverUrl" :src="$mediaSrc(s.coverUrl)" :alt="s.name" loading="lazy">
        <span v-else class="ai-post-fallback">❀</span>
        <div class="ai-post-copy">
          <strong>{{s.name}} · {{s.campus==='LIHU'?'丽湖':'粤海'}}</strong>
          <small>{{s.photoTip||s.locationHint||s.description}}</small>
        </div>
        <em class="ai-card-arrow">↗</em>
      </button>
    </div>
  </div>

  <div v-if="m.result?.similarUsers?.length" class="ai-cards-section">
    <span class="ai-sec-label">◎ 与你兴趣同频的同学</span>
    <div class="ai-user-grid">
      <div class="ai-user-card" v-for="u in m.result.similarUsers" :key="u.userId||u.id">
        <button type="button" class="ai-user-info" @click="palOpen=false;$person(u.userId||u.id)">
          <span class="portrait">
            <span>{{(u.nickname||'同').slice(0,1)}}</span>
            <img v-if="u.avatarUrl" :src="$mediaSrc(u.avatarUrl)" alt="" @error="$event.target.hidden=true">
          </span>
          <div>
            <strong>{{u.nickname||'深大同学'}} <em v-if="u.similarityPercent" class="ai-sim-badge">{{u.similarityPercent}}% 同频</em></strong>
            <small>{{u.bio||u.reason||'共同关注校园日常与摄影记录'}}</small>
          </div>
        </button>
        <button type="button" class="ai-dm-btn" @click="palOpen=false;direct(u)">✉ 私聊</button>
      </div>
    </div>
  </div>

  <section v-if="m.result?.storyDraft" class="ai-story-draft">
    <div class="draft-ribbon">
      <span class="eyebrow">STORY CURATION DRAFT · 故事集策展草稿</span>
      <span class="draft-count-pill">收录 {{m.result.storyDraft.postIds?.length||0}} 篇印记 · 私密珍藏</span>
    </div>
    <h3>《{{m.result.storyDraft.title}}》</h3>
    <p>{{m.result.storyDraft.description}}</p>
    <div class="draft-actions">
      <button type="button" class="primary" :disabled="busy||m.saved" @click="confirmStory(m)">{{m.saved?'✓ 已存入拾光记忆馆':'✦ 确认创建这本故事集'}}</button>
    </div>
  </section>
</div></article><div class="thinking-note" v-if="thinking" role="status">小拾正在翻阅你的校园手账<span class="ink-dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>

<div class="studio-quick-prompts" v-if="agentMessages.length">
  <small>快捷提问：</small>
  <button type="button" v-for="[lbl,q] in [['☼ 最近印记','帮我回顾最近的校园印记'],['▤ 整理故事集','把我的印记整理成一个故事集'],['❀ 当季风物','最近校园里有哪些当季风物？'],['🐱 荔园猫猫','帮我找找关于校园猫猫的印记']]" :key="lbl" :disabled="thinking" @click="question=q;$refs.guideInput.focus()">{{lbl}}</button>
</div>
<div v-if="guideError" role="alert" class="pal-error">{{guideError}}</div><form @submit.prevent="ask" class="compose studio-compose"><input ref="guideInput" v-model="question" :readonly="thinking" maxlength="500" placeholder="输入想找的校园记忆、风物机位或故事主题…" required><button class="primary" :disabled="thinking||!question.trim()">{{thinking?'思考中…':'发送 ✦'}}</button></form></section>
</main><teleport to="body"><companion :account="user?.id" ref="palTrigger" :page="page" :thinking="thinking" :hidden="page==='agent'||palOpen" @open="togglePal"/></teleport><post-detail v-if="selected" :key="selected.id" :post="selected" :user="user" @close="selected=null" @updated="load()" @direct="direct"/><user-card v-for="(id,i) in people" :key="i+'-'+id" :id="id" :user="user" @close="people.pop()" @direct="direct"/></div>`})
app.config.globalProperties.$feedPreview=value=>{
 const url=mediaSrc(value)
 return typeof url==='string'&&url.includes('/files/assets/')&&url.includes('.jpg?ticket=')?url+'&preview=true':url
}
app.config.globalProperties.$mediaSrc = mediaSrc
app.config.globalProperties.$person=showPerson
app.mount('#app')
