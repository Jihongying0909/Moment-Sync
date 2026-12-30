import {localStats} from './notebook.js'
import {JournalView,StoryBook} from './journal-view.js'
import {Notifications} from './notifications.js'
import {PeopleSearch,mergeRows,followers} from './people.js'
import {UserCard} from './user-card.js'
import {AnnualReport} from './annual-report.js'
import {PostDetail} from './post-detail.js'
import {ref,watch,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'
import {CampusMap} from './campus-map.js'
import {PostActions} from './post-actions.js'
import {PostEditor} from './post-editor.js'
import {Workshop} from './workshop.js'
import {SpotDetail} from './spot-detail.js'
import {ProfileDashboard} from './profile.js'
import {SocialHub} from './social-hub.js'
export const BrandLogo={template:`<svg class="moment-logo" viewBox="0 0 64 64" aria-label="拾光同频拍立得标志" role="img"><circle cx="33" cy="33" r="22" fill="#f2e4ad" opacity=".32"/><rect x="14" y="19" width="31" height="34" rx="6" transform="rotate(-8 14 19)" fill="#d8decf"/><g class="logo-photo" transform="rotate(-8 16 16)"><rect x="16" y="16" width="31" height="34" rx="5" fill="#fffdf6" stroke="#4d5146" stroke-width="2.4"/><rect x="21" y="21" width="21" height="19" rx="2" fill="#f2e4ad" stroke="#4d5146" stroke-width="2"/><circle cx="27" cy="26" r="2.4" fill="#e5987e"/><path d="M22 35Q27 30 33 35L41 32V39H22Z" fill="#c7d8b6" stroke="#4d5146" stroke-width="1.5"/></g><path d="M43 10L45 15L50 17L45 19L43 24L41 19L36 17L41 15Z" fill="#f2e4ad" stroke="#4d5146" stroke-width="2"/><path d="M50 9Q57 11 58 17M49 13Q53 14 54 18" fill="none" stroke="#4d5146" stroke-width="2" stroke-linecap="round"/></svg>`}
import {NotebookIcon} from './icons.js'
export const FeaturePanel={components:{NotebookIcon,JournalView,StoryBook,Notifications,PeopleSearch,UserCard,AnnualReport,PostDetail,Workshop,PostEditor,PostActions,CampusMap,ProfileDashboard,SpotDetail,SocialHub},props:['page','user'],emits:['chat','direct','updated','logout','publish','diary'],setup(props,{emit}){
const notebook=ref(null),reports=ref([]),showReports=ref(false),requestDirection=ref('incoming'),timelineFilter=ref({year:'',startDate:'',endDate:''});const buddyMessages=ref([]),dialogText=ref('');const userCard=ref(null),reader=ref(null);const optionsFriends=ref([]),optionsPosts=ref([]),pickedFriends=ref([]),pickedPosts=ref([]),capsuleEditor=ref(false);const bookMode=ref('read'),draftStory=ref({});function confirmRemoval(message,action){if(!busy.value&&window.confirm(message))action()}
const collaborator=ref(''),storyPost=ref('');const workshop=ref(null);const tab=ref(''),list=ref([]),detail=ref(null),entries=ref([]),error=ref(''),notice=ref(''),busy=ref(false),form=ref({}),editing=ref(false),kind=ref(''),profile=ref({}),pageNo=ref(1),hasMore=ref(false)
const tabs={social:[['circles','兴趣圈子'],['topics','校园话题'],['buddies','校园搭子'],['similar','同频推荐']],profile:[['friends','我的好友'],['requests','好友申请'],['notifications','通知中心'],['following','我的关注'],['followers','我的粉丝']],memory:[['timeline','时光轴'],['calendar','拾光日历'],['trail','个人足迹'],['badges','我的徽章'],['film','时光放映机'],['stories','故事集'],['capsules','时光胶囊'],['annual-report','年度报告']],scenery:[['spots','风物图鉴'],['postcards','我的明信片']]}
const journal=['calendar','trail','badges','film']
const paths={film:'/memories/timeline',calendar:'/memories/timeline',trail:'/memories/timeline',badges:'/memories/timeline',circles:'/circles',topics:'/topics',buddies:'/buddies',similar:'/social/similar-users',friends:'/friends',requests:'/friends/requests',notifications:'/notifications',timeline:'/memories/timeline',stories:'/stories',capsules:'/memories/capsules','annual-report':'/memories/annual-report',spots:'/scenery/spots',postcards:'/scenery/postcards/mine'}
let requestVersion=0;
async function act(fn){busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
async function load(append=false){if(props.page==='social')return;append=append===true;const serial=++requestVersion;await act(async()=>{detail.value=null;entries.value=[];const nextPage=append?pageNo.value+1:1;if(['settings','security','notifications'].includes(tab.value)){list.value=[];hasMore.value=false;return}const path=['following','followers'].includes(tab.value)?'/users/'+props.user.id+'/'+tab.value:paths[tab.value];const query=new URLSearchParams({page:String(nextPage),pageSize:'20',...(tab.value==='requests'?{direction:requestDirection.value}:{}),...(tab.value==='timeline'?Object.fromEntries(Object.entries(timelineFilter.value).filter(([k,v])=>v)): {})});if(journal.includes(tab.value))query.set('notebook','true');const r=await api(path+'?'+query);if(serial!==requestVersion)return;notebook.value=r?.notebook||null;let a=items(r);if(tab.value==='followers')a=await followers(a,props.user.id);if(serial!==requestVersion)return;if(tab.value==='timeline'||journal.includes(tab.value))a=r?.groups?.flatMap(g=>g.items||[])||a;if(!notebook.value&&journal.includes(tab.value))notebook.value=localStats(a);if(props.user?.id&&notebook.value&&journal.includes(tab.value))window.dispatchEvent(new CustomEvent('pal-growth',{detail:{...notebook.value,account:props.user.id,memoryCount:r?.onThisDay?.length||0}}));if(tab.value==='capsules'&&a.some(item=>item.locked===false))window.dispatchEvent(new CustomEvent('pal-reminder',{detail:'有已开启的时光胶囊，可以拆信啦。'}));if(tab.value==='annual-report')a=[r];pageNo.value=nextPage;list.value=['friends','requests','following','followers','similar'].includes(tab.value)?mergeRows(append?list.value:[],a):append?[...list.value,...a]:a;hasMore.value=Boolean(r?.hasMore||r?.total>pageNo.value*20)})}
function reset(){reader.value=null;userCard.value=null;workshop.value=null;showReports.value=false;tab.value=tabs[props.page][0][0];list.value=[];detail.value=null;editing.value=false;notice.value='';load()}
function updatePerson({detail}){
  if(!['followers','following','similar'].includes(tab.value))return
  const row=list.value.find(r=>String(r.userId||r.id)===detail.id)
  if(row&&typeof detail.following==='boolean')row.followed=detail.following
}
const now=ref(Date.now())
let tick
onMounted(()=>{tick=setInterval(()=>{if(tab.value==='capsules')now.value=Date.now()},30000)})
onUnmounted(()=>clearInterval(tick))
function remaining(value){
 const diff=Date.parse(String(value).replace(' ','T'))-now.value
 if(!Number.isFinite(diff))return '封存中'
 if(diff<=0)return '刷新查看'
 const min=Math.ceil(diff/60000)
 return min>=1440?'还剩 '+Math.floor(min/1440)+' 天':min>=60?'还剩 '+Math.floor(min/60)+' 小时':'还剩 '+min+' 分钟'
}
const filmYear=ref('')
function showFilm(y){shortcut({detail:'film'});filmYear.value=String(y)}
watch(tab,value=>{if(value!=='film')filmYear.value=''})
function shortcut(e){
  filmYear.value=''
  if(props.page==='memory'&&tabs.memory.some(([key])=>key===e.detail)){
   tab.value=e.detail;editing.value=false;list.value=[];load()
  }
}
watch(()=>props.page,reset);onMounted(()=>{reset();window.addEventListener('journal-tab',shortcut)})
onUnmounted(()=>window.removeEventListener('journal-tab',shortcut))
onMounted(()=>window.addEventListener('person-change',updatePerson))
onUnmounted(()=>window.removeEventListener('person-change',updatePerson))
async function open(r){entries.value=[];bookMode.value='read';const serial=++requestVersion;showReports.value=false;await act(async()=>{if(['timeline','capsules'].includes(tab.value)){if(r.locked){detail.value=r;return}reader.value=await api('/posts/'+r.id);return}const route={circles:'/circles/',topics:'/topics/',buddies:'/buddies/',stories:'/stories/',spots:'/scenery/spots/'}[tab.value];if(route){const next={...r,...await api(route+r.id)};if(serial!==requestVersion)return;detail.value=next;entries.value=items(detail.value?.posts||detail.value?.feed||detail.value);if(tab.value==='spots')entries.value=items(await api(`/scenery/spots/${r.id}/feed`))}else detail.value=r;if(tab.value==='buddies')buddyMessages.value=items(await api('/buddies/'+r.id+'/messages'));if(tab.value==='stories'){draftStory.value={title:detail.value.title,description:detail.value.description,visibility:detail.value.visibility};collaborator.value='';storyPost.value='';optionsFriends.value=[];optionsPosts.value=[];optionsFriends.value=items(await api('/friends'));optionsPosts.value=items(await api('/posts?authorId='+props.user.id))}})}
const locks=new Set()
async function mutation(path,method='POST',data){if(locks.has(path))return;locks.add(path);try{await act(async()=>{await api(path,{method,data});notice.value='操作已保存，小程序刷新后同步可见';await load()})}finally{locks.delete(path)}}
async function create(type){pickedFriends.value=[];pickedPosts.value=[];try{optionsFriends.value=items(await api('/friends'));optionsPosts.value=items(await api('/posts'))}catch(e){error.value=e.message}kind.value=type;form.value={title:'',name:'',description:'',visibility:'PRIVATE',content:'',userId:'',postIds:'',maxMembers:2};editing.value=true}
async function save(){if(busy.value)return;await act(async()=>{const f={...form.value};if(kind.value==='stories')f.postIds=pickedPosts.value;const endpoint={circles:'/circles',buddies:'/buddies',stories:'/stories',request:'/friends/requests',group:'/chats/conversations'}[kind.value];if(kind.value==='request'){f.receiverId=f.userId;delete f.userId}if(kind.value==='group'){f.type='GROUP';f.memberIds=pickedFriends.value}await api(endpoint,{method:'POST',data:f});editing.value=false;notice.value='创建成功';await load()})}
async function saveProfile(){await act(async()=>{await api('/users/me/profile',{method:'PUT',data:{nickname:profile.value.nickname,avatarUrl:profile.value.avatarUrl||'',bio:profile.value.bio||'',tagIds:(profile.value.interests||profile.value.interestTags||profile.value.tags||[]).map(t=>String(t.id||t))}});notice.value='资料已更新'})}
async function removeFriend(r){if(confirm('确定解除与 '+(r.nickname||'这位同学')+' 的好友关系？'))await mutation('/friends/'+r.id,'DELETE')}
async function detailAction(path,method='POST',data){await act(async()=>{await api(path,{method,data});const id=detail.value.id;await open({id});notice.value='操作已保存'})}
async function buddyChat(group=false){await act(async()=>{const c=await api('/buddies/'+detail.value.id+(group?'/group':'/direct'),{method:'POST'});emit('chat',c.id?c:{id:c.conversationId})})}
async function circleReports(){await act(async()=>{reports.value=items(await api('/circles/'+detail.value.id+'/reports'));showReports.value=true})}
async function handleReport(r,action){await act(async()=>{await api('/circles/'+detail.value.id+'/reports/'+r.id,{method:'PATCH',data:{action,note:'圈内处理'}});await circleReports()})}
async function reportTarget(type,id){const reason=prompt('请填写举报原因');if(reason?.trim())await act(async()=>{await api('/reports',{method:'POST',data:{targetType:type,targetId:String(id),reason:reason.trim()}});notice.value='举报已提交'})}
async function openNotice(r){
  if(r.targetType==='USER')userCard.value=String(r.targetId)
  else if(r.targetType==='FRIEND_REQUEST'){
    tab.value=r.type==='FRIEND_ACCEPTED'?'friends':'requests'
    requestDirection.value='incoming'
    await load()
  }else if(['POST','CAPSULE'].includes(r.targetType)){
    await act(async()=>{reader.value=await api('/posts/'+r.targetId)})
  }else if(r.targetType==='SCENERY_SPOT'){
    await act(async()=>{detail.value=await api('/scenery/spots/'+r.targetId)})
  }
}
function contact(r){
  const request=tab.value==='requests'
  const incoming=requestDirection.value==='incoming'
  const id=String(request?(incoming?r.senderId:r.receiverId):(r.userId||r.id))
  const name=request?(incoming?r.senderName:r.receiverName):(r.nickname||r.username)
  const avatar=request?(incoming?r.senderAvatar:r.receiverAvatar):r.avatarUrl
  return {id,name:name||(request&&!incoming?'申请对象':'校园同学'),avatar}
}
const filterOpen=ref(false),period=ref('all'),dateDraft=ref({})
function selectPeriod(key){
 const now=new Date(),year=now.getFullYear(),prefix=year+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'
 const filters={all:{},month:{startDate:prefix+'01',endDate:prefix+new Date(year,now.getMonth()+1,0).getDate()},year:{year},custom:{...dateDraft.value}}
 timelineFilter.value=filters[key]
 period.value=Object.values(filters[key]).some(Boolean)?key:'all'
 if(key==='all')dateDraft.value={}
 filterOpen.value=false
 load()
}
return{filterOpen,period,dateDraft,selectPeriod,bookMode,draftStory,confirmRemoval,notebook,journal,contact,openNotice,reports,showReports,requestDirection,timelineFilter,circleReports,handleReport,buddyMessages,dialogText,detailAction,buddyChat,reportTarget,userCard,reader,removeFriend,optionsFriends,optionsPosts,pickedFriends,remaining,filmYear,showFilm,pickedPosts,capsuleEditor,collaborator,storyPost,workshop,tab,list,detail,entries,error,notice,busy,form,editing,kind,profile,tabs,pageNo,hasMore,load,open,mutation,create,save,saveProfile,emit,act,api}},template:`<social-hub v-if="page==='social'" :user="user" @chat="emit('chat',$event)" @direct="emit('direct',$event)" @publish="emit('publish',$event)"/><section v-else :data-section="tab" :class="{'feature-profile':page==='profile'}"><profile-dashboard v-if="page==='profile'" :user="user" :tab="tab" @select="tab=$event;editing=false;load()" @updated="emit('updated',$event)" @logout="emit('logout')"/>
<div :class="page!=='profile'?'panel-pass':(['security','settings'].includes(tab)?'profile-return':'contact-book')">
<div v-if="page==='profile'" class="contact-title"><h2>校园通讯录</h2><button v-if="tab==='friends'" @click="create('group')">＋ 创建群聊</button></div>
<div :class="page==='profile'?'panel-pass':'section-bar'"><div class="tabs"><button v-for="t in tabs[page]" :aria-pressed="tab===t[0]" :class="{primary:tab===t[0]}" @click="list=[];tab=t[0];editing=false;load()">{{t[1]}}</button></div>
<div class="section-actions" v-if="page!=='profile'"><button v-if="tab==='capsules'" @click="capsuleEditor=true">＋ 写给未来的信</button><button v-if="['circles','buddies','stories'].includes(tab)" @click="create(tab)">＋ {{tab==='circles'?'创建圈子':tab==='buddies'?'发布招募':'创建故事集'}}</button><button v-if="tab!=='annual-report'" :disabled="busy" @click="load">{{busy?'同步中…':'刷新'}}</button></div></div>
<campus-map v-if="page==='scenery'&&tab==='spots'" @open="open"/><post-editor :user="user" v-if="capsuleEditor" :capsule="true" @saved="capsuleEditor=false;load()" @cancel="capsuleEditor=false"/>
<p v-if="error" class="error paper" role="alert">{{error}} <button @click="load">重试</button></p><p v-if="notice" class="notice" role="status">{{notice}}</p>
<div class="contact-find" v-if="tab==='friends'">
  <people-search @open="userCard=$event"/>
  <button @click="create('request')">添加好友</button>
</div>
<div :class="page==='profile'?'contact-scroll':'panel-pass'">
<notifications v-if="tab==='notifications'" @open="openNotice"/><div v-else-if="page==='profile'&&!['settings','security'].includes(tab)" class="contact-subbar"><div v-if="tab==='requests'" class="tabs contact-sub-tabs"><button type="button" :class="{primary:requestDirection==='incoming'}" @click="requestDirection='incoming';load()">收到的申请</button><button type="button" :class="{primary:requestDirection==='outgoing'}" @click="requestDirection='outgoing';load()">发出的申请</button></div><strong v-else>{{({friends:'好友列表',following:'我关注的同学',followers:'关注我的同学'})[tab]||'通讯录列表'}}</strong><button type="button" class="contact-refresh-btn" :disabled="busy" @click="load()">↻ {{busy?'同步中…':'刷新'}}</button></div>
<div v-if="tab==='timeline'" class="date-strip">
 <button v-for="(label,key) in {all:'全部',month:'本月',year:'今年'}" :key="key" :aria-pressed="period===key" @click="selectPeriod(key)">{{label}}</button>
 <button :aria-expanded="filterOpen" :aria-pressed="period==='custom'" @click="filterOpen=!filterOpen">自选日期 {{filterOpen?'⌃':'⌄'}}</button>
 <small v-if="period!=='all'">{{timelineFilter.year||(timelineFilter.startDate||'最早')+' 至 '+(timelineFilter.endDate||'今天')}}</small>
 <form v-if="filterOpen" @submit.prevent="selectPeriod('custom')">
  <label>年份<input type="number" min="1000" max="9999" v-model="dateDraft.year" @input="dateDraft.startDate=dateDraft.endDate=''" placeholder="所有年份"></label>
  <label>开始日期<input type="date" :max="dateDraft.endDate" @input="dateDraft.year=''" v-model="dateDraft.startDate"></label>
  <label>结束日期<input type="date" :min="dateDraft.startDate" @input="dateDraft.year=''" v-model="dateDraft.endDate"></label>
  <button class="primary">筛选记忆</button>
 </form>
</div><form v-if="editing" class="paper editor" @submit.prevent="save"><h2>{{kind==='request'?'发送好友申请':kind==='group'?'创建群聊':'记录新的校园故事'}}</h2><label v-if="!['request','group'].includes(kind)">名称 / 标题<input v-if="kind==='circles'" v-model.trim="form.name" required maxlength="100"><input v-else v-model.trim="form.title" required maxlength="100"></label><label v-if="kind==='group'">群名称<input v-model.trim="form.name" required maxlength="100"></label><label v-if="['request','group'].includes(kind)">{{kind==='group'?'选择好友':'对方用户 ID'}}<select v-if="kind==='group'" v-model="pickedFriends" multiple required><option v-for="f in optionsFriends" :value="String(f.id)">{{f.nickname||f.username}}</option></select><input v-else v-model.trim="form.userId" required pattern="[0-9]+"></label><label v-else>简介<textarea v-model="form.description" maxlength="500"></textarea></label><label v-if="kind==='stories'">选择收录的印记<select v-model="pickedPosts" multiple><option v-for="p in optionsPosts" :value="String(p.id)">{{p.title}}</option></select></label><label v-if="kind==='buddies'">地点<input v-model="form.campusLocation"></label><label v-if="kind==='buddies'">活动时间<input type="datetime-local" v-model="form.eventTime"></label><button class="primary" :disabled="busy">保存</button> <button type="button" @click="editing=false">取消</button></form>
<journal-view :initial-year="filmYear" :stats="notebook" v-if="['calendar','badges','film'].includes(tab)&&!busy" :mode="tab" :posts="list" @open="reader=$event" @publish="emit('diary',$event)"/>
<campus-map v-if="tab==='trail'&&!busy" :records="list" @read="reader=$event"/>
<p v-if="busy&&!list.length" class="paper empty">正在同步校园数据…</p><p v-else-if="!list.length&&!editing&&!journal.includes(tab)&&!['settings','security','notifications'].includes(tab)" class="paper empty">{{({friends:'还没有好友，输入账号或昵称找找同学吧。',requests:'暂无好友申请',following:'还没有关注同学',followers:'暂时还没有粉丝'})[tab]||'这里暂时没有记录。可以创建内容，或使用小程序中的同一账号继续记录。'}}</p><annual-report @film="showFilm" v-if="tab==='annual-report'"/>
<div class="contact-list" v-if="page==='profile' && ['friends','requests','following','followers'].includes(tab)">
  <article class="contact-row" v-for="r in list" :key="r.id">
    <button class="contact-person" @click="userCard=contact(r).id" :aria-label="'查看'+contact(r).name+'的资料'">
      <span class="contact-face">{{contact(r).name.slice(0,1)}}
        <img v-if="contact(r).avatar" :key="contact(r).avatar" :src="$mediaSrc(contact(r).avatar)" @error="$event.target.hidden=true" alt="">
      </span>
      <span class="contact-label"><strong>{{contact(r).name}}</strong>
        <small>{{r.username?'@'+r.username+' · ':''}}拾光号 {{contact(r).id}}</small>
        <span v-if="r.bio||r.message">{{r.bio||r.message}}</span>
      </span>
    </button>
    <div class="contact-controls">
      <button v-if="tab==='friends'" class="primary" @click="emit('direct',r)"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M7 10h2m2 0h2m2 0h2"/></svg>发消息</button>
      <button @click="userCard=contact(r).id">查看资料</button>
      <button v-if="tab==='friends'" class="contact-remove" @click="removeFriend(r)">解除好友</button>
      <button v-if="tab==='following'" :disabled="busy" @click="mutation('/users/'+r.id+'/follow','DELETE')">取消关注</button>
      <button v-if="tab==='followers'" :disabled="r.followed||busy" @click="mutation('/users/'+r.id+'/follow')">{{r.followed?'已关注':'关注'}}</button>
      <template v-if="tab==='requests'">
        <template v-if="requestDirection==='incoming'&&r.status==='PENDING'">
          <button class="primary" :disabled="busy" @click="mutation('/friends/requests/'+r.id,'PATCH',{action:'ACCEPT'})">接受</button>
          <button :disabled="busy" @click="mutation('/friends/requests/'+r.id,'PATCH',{action:'REJECT'})">拒绝</button>
        </template>
        <small v-else>{{({PENDING:'等待回应',ACCEPTED:'已通过',REJECTED:'已拒绝'})[r.status]||r.status}}</small>
      </template>
    </div>
  </article>
</div>
<div v-else-if="tab==='timeline'" class="timeline-sheets">
 <button v-for="(r,i) in list" :key="r.id" class="memory-sheet" @click="open(r)">
  <strong><b>#{{i+1}}</b>{{r.title||'未命名印记'}}</strong>
  <span v-if="r.content||r.excerpt" class="sheet-copy">{{r.content||r.excerpt}}</span>
  <img v-if="r.imageUrl||r.coverUrl" :key="r.imageUrl||r.coverUrl" :src="$mediaSrc(r.imageUrl||r.coverUrl)" loading="lazy" alt="" @error="$event.target.hidden=true">
  <small>{{String(r.createdAt||r.date||'').slice(0,10)}}<span v-if="r.campusLocation"> · {{r.campusLocation}}</span></small>
 </button>
</div>
<div class="letter-list" v-else-if="tab==='capsules'">
 <button class="letter-item" v-for="r in list" :key="r.id" @click="open(r)">
  <span class="seal-icon" :class="{opened:!r.locked}"><notebook-icon name="chat"/></span>
  <span><strong>{{r.title||'写给未来的信'}}</strong><small>{{r.locked?'预约开启':'开启于'}} · {{String(r.unlockAt||'时间待定').replace('T',' ').slice(0,16)}}</small></span>
  <span class="seal-label" :class="{opened:!r.locked}">{{r.locked?remaining(r.unlockAt):'已开启'}}　›</span>
 </button>
</div>
<div class="cards" v-else-if="!journal.includes(tab)&&!['settings','security','annual-report','notifications'].includes(tab)"><article class="paper card" v-for="(r,i) in list" :key="r.id||i"><button class="person-link" v-if="tab==='similar'" @click="userCard=String(r.userId||r.id)">
<img v-if="r.avatarUrl" :src="$mediaSrc(r.avatarUrl)" alt=""><span v-else class="initial">{{(r.nickname||r.username||'光').slice(0,1)}}</span>
{{r.nickname||r.username||'校园同学'}}</button><img v-else-if="r.coverUrl||r.imageUrl||r.avatarUrl"  :src="$mediaSrc(r.coverUrl||r.imageUrl||r.avatarUrl)" alt="校园记录" loading="lazy"><span class="eyebrow" v-if="tab!=='similar'">{{tab==='postcards'?((r.campus==='LIHU'?'丽湖校区':r.campus==='YUEHAI'?'粤海校区':'校园风物')+(r.status?' · '+r.status:'')):(r.createdAt||(r.status==='ACTIVE'?(r.joined?'已加入':'开放中'):r.status)||r.campus||'校园拾光')}}</span><h2 v-if="tab!=='similar'">{{r.spotName||r.title||r.name||r.nickname||(requestDirection==='incoming'?r.senderName:null)||r.sender?.nickname||r.actor?.nickname||r.username||(r.senderId?(requestDirection==='incoming'?'来自拾光号 '+r.senderId:'发给拾光号 '+r.receiverId):null)||(r.year?r.year+' 年度拾光':'校园通知')}}</h2><p>{{r.blessingText||r.content||r.description||r.bio||r.photoTip||r.summary||r.message||(tab==='similar'?'暂未填写个人简介':'翻开看看这段校园时光')}}</p><p v-if="tab==='annual-report'">印记 {{r.postCount||r.totalPosts||0}} 条 · 时光汇成一本笔记</p><footer><button v-if="tab==='similar'" @click="userCard=String(r.userId||r.id)">查看扉页</button><button v-if="['circles','topics','buddies','stories','spots','timeline','capsules'].includes(tab)" @click="open(r)">查看详情</button><button v-if="tab==='similar'" :disabled="r.followed||busy" @click="mutation('/users/'+(r.userId||r.id)+'/follow')">{{r.followed?'已关注':'关注'}}</button><a v-if="tab==='postcards'" :href="$mediaSrc(r.imageUrl)" target="_blank" rel="noopener">预览 / 下载明信片 ↗</a></footer></article></div><button class="next-leaf" v-if="hasMore" :disabled="busy" @click="load(true)">{{busy?'正在加载…':'再翻一页'}}<span aria-hidden="true">⌄</span></button>
</div>
</div><user-card v-if="userCard" :id="userCard" :user="user" @close="userCard=null" @direct="emit('direct',$event)"/><post-detail v-if="reader" :post="reader" :user="user" @close="reader=null" @updated="reader=null;load()" @direct="emit('direct',$event)"/><spot-detail v-if="detail&&['spots','notifications'].includes(tab)" :spot="detail" @close="detail=null" @workshop="workshop=$event;detail=null" @publish="emit('publish',$event);detail=null" @direct="emit('direct',$event)"/><workshop v-if="workshop" :spot="workshop" @close="workshop=null"/><div v-if="detail&&tab==='capsules'" class="overlay" @click.self="detail=null" @keydown.esc="detail=null">
 <section class="paper detail sealed-note" role="dialog" aria-modal="true" aria-label="封存的时光胶囊">
 <button class="close" @click="detail=null" aria-label="关闭">×</button>
 <span class="seal-icon"><notebook-icon name="chat"/></span><small>时光胶囊 · 封存中</small>
 <h2>{{detail.title||'写给未来的信'}}</h2>
 <p>将于 {{String(detail.unlockAt||'约定时间').replace('T',' ')}} 开启</p>
 <p v-if="error" role="alert">{{error}}</p>
 <footer><button v-if="detail.canDelete" class="book-danger" :disabled="busy" @click="confirmRemoval('确认永久删除这封时光胶囊？',()=>mutation('/posts/'+detail.id,'DELETE'))">删除胶囊</button><button class="primary" @click="detail=null">知道了</button></footer>
 </section></div>
<div v-else-if="detail&&!['spots','notifications'].includes(tab)" class="overlay" @click.self="detail=null"><section class="paper detail" :class="{'book-modal':tab==='stories'}" role="dialog"  aria-modal="true" aria-label="功能详情"><button class="close" @click="detail=null" aria-label="关闭">×</button><p v-if="detail.locked" class="notice">这封时光胶囊将在 {{detail.unlockAt}} 开启。</p><h2>{{detail.name||detail.title||detail.circle?.name||'校园记录'}}</h2><div class="book-tabs" v-if="tab==='stories'">
<button :aria-pressed="bookMode==='read'" @click="bookMode='read'">翻阅</button>
<button :aria-pressed="bookMode==='index'" @click="bookMode='index'">目录 · {{entries.length}}</button>
<button v-if="detail.canManage||detail.canEditPosts" :aria-pressed="bookMode==='edit'" @click="bookMode='edit'">管理</button></div>
<story-book v-if="tab==='stories'&&entries.length" v-show="bookMode==='read'" :story="detail" :posts="entries" @open="detail=null;reader=$event"/><img v-else-if="detail.coverUrl&&(tab!=='stories'||bookMode==='read')" :src="$mediaSrc(detail.coverUrl)" alt="封面"><p v-if="tab!=='stories'||bookMode==='read'">{{detail.description||detail.content||detail.photoTip}}</p>
<p v-if="tab==='stories'&&!entries.length&&bookMode!=='edit'" class="muted">还没有收录印记</p><div v-if="tab==='stories'&&bookMode==='edit'" class="story-tools">
  <p v-if="error" role="alert">{{error}}</p>
  <details v-if="detail.canManage">
    <summary>编辑故事集</summary>
    <form @submit.prevent="mutation('/stories/'+detail.id,'PUT',draftStory)">
      <label>书名<input v-model.trim="draftStory.title" required maxlength="100"></label>
      <label>简介<textarea v-model="draftStory.description" maxlength="500"></textarea></label>
      <label>谁可以看<select v-model="draftStory.visibility"><option value="PRIVATE">仅自己</option><option value="PUBLIC">公开</option><option value="CONNECTIONS">关系可见</option></select></label>
      <button class="primary" :disabled="busy||!draftStory.title">保存修改</button>
    </form>
  </details>
  <details v-if="detail.canManage">
    <summary>共建好友 · {{detail.collaborators?.length||0}}</summary>
    <div class="book-line" v-for="c in detail.collaborators" :key="c.userId">
      <span>{{c.nickname}} · 拾光号 {{c.userId}}</span>
      <button class="book-danger" :disabled="busy" @click="confirmRemoval('移除共建好友「'+c.nickname+'」？',()=>mutation('/stories/'+detail.id+'/collaborators','DELETE',{userId:c.userId}))">移除</button>
    </div>
    <div class="book-line">
      <select aria-label="选择协作好友" v-model="collaborator"><option value="">选择好友</option>
        <option v-for="f in optionsFriends.filter(f=>!detail.collaborators?.some(c=>String(c.userId)===String(f.id)))" :key="f.id" :value="f.id">{{f.nickname}} · 拾光号 {{f.id}}</option>
      </select>
      <button class="primary" :disabled="busy||!collaborator" @click="mutation('/stories/'+detail.id+'/collaborators','POST',{userId:collaborator,role:'EDITOR'})">邀请共建</button>
    </div>
  </details>
  <details v-if="detail.canEditPosts">
    <summary>添加印记</summary>
    <div class="book-line">
      <select aria-label="选择印记" v-model="storyPost"><option value="">选择我的印记</option>
        <option v-for="p in optionsPosts.filter(p=>!entries.some(e=>String(e.id)===String(p.id)))" :key="p.id" :value="p.id">{{p.title||p.content?.slice(0,24)||'未命名印记'}}</option>
      </select>
      <button class="primary" :disabled="busy||!storyPost" @click="mutation('/stories/'+detail.id+'/posts','POST',{postId:storyPost})">收录印记</button>
    </div>
  </details>
  <h3>收录印记 · {{entries.length}}</h3>
  <p v-if="!entries.length" class="muted">这本故事集还没有印记。</p>
</div><button v-if="tab==='spots'" class="primary" @click="workshop=detail;detail=null">制作实拍明信片</button><details v-if="tab==='circles'&&detail.canManage" class="circle-tools"><summary>编辑圈子资料</summary><form class="editor" @submit.prevent="detailAction('/circles/'+detail.id,'PUT',{name:detail.name,description:detail.description,category:detail.category,coverUrl:detail.coverUrl})"><label>圈子名称<input v-model.trim="detail.name" required maxlength="100"></label><label>圈子简介<textarea v-model="detail.description" maxlength="500"></textarea></label><button :disabled="busy">保存圈子资料</button></form></details><div class="tabs"><button v-if="tab==='circles'&&!detail.joined" :disabled="busy" @click="detailAction('/circles/'+detail.id+'/members')">加入圈子</button><button v-if="tab==='circles'&&detail.joined&&detail.memberRole!=='OWNER'" :disabled="busy" @click="detailAction('/circles/'+detail.id+'/members/me','DELETE')">退出圈子</button><button v-if="tab==='circles'&&detail.joined" @click="emit('publish',{circleId:detail.id});detail=null">在圈内写印记</button><button v-if="tab==='circles'&&detail.canManage" @click="circleReports">圈内举报审核</button><button v-if="tab==='buddies'&&!detail.joined" :disabled="busy" @click="detailAction('/buddies/'+detail.id+'/signups','POST',{message:'希望一起参加'})">报名同行</button><button v-if="tab==='buddies'&&String(detail.userId)!==String(user.id)" :disabled="busy" @click="buddyChat()">联系发起者</button><button v-if="tab==='buddies'&&String(detail.userId)===String(user.id)" :disabled="busy" @click="buddyChat(true)">发起搭子群聊</button><button v-if="tab==='spots'" @click="mutation('/scenery/spots/'+detail.id+'/wish')">标记想去</button><button v-if="tab==='spots'" @click="mutation('/scenery/spots/'+detail.id+'/wish','DELETE')">取消想去</button></div><section v-if="tab==='circles'&&showReports&&detail.canManage"><h3>圈内举报</h3><p v-if="!reports.length" class="muted">暂时没有待处理的举报。</p><article v-for="r in reports" :key="r.id" class="comment"><strong>{{r.targetTitle}}</strong><p>{{r.reason}} · {{r.status}}</p><div v-if="r.status==='PENDING'" class="tabs"><button @click="handleReport(r,'REJECT')" :disabled="busy">驳回</button><button @click="handleReport(r,r.targetType==='POST'?'REMOVE_POST':'DELETE_COMMENT')" :disabled="busy">{{r.targetType==='POST'?'移出印记':'删除评论'}}</button></div></article></section><section v-if="tab==='buddies'"><h3>搭子留言板</h3><article class="comment" v-for="m in buddyMessages" :key="m.id"><small>拾光号 {{m.userId}} · {{m.createdAt}}</small><p>{{m.content}}</p></article><form class="compose" @submit.prevent="detailAction('/buddies/'+detail.id+'/messages','POST',{content:dialogText});dialogText=''"><input v-model.trim="dialogText" required maxlength="200" placeholder="留言问问活动细节…"><button :disabled="busy">发送留言</button></form></section><div class="timeline-sheets" v-if="tab==='stories'&&bookMode==='index'">
 <button v-for="(r,i) in entries" :key="r.id" class="memory-sheet" @click="detail=null;reader=r">
  <strong><b>#{{i+1}}</b>{{r.title||'未命名印记'}}</strong>
  <span v-if="r.content||r.excerpt" class="sheet-copy">{{r.content||r.excerpt}}</span>
  <img v-if="r.imageUrl||r.coverUrl" :key="r.imageUrl||r.coverUrl" :src="$mediaSrc(r.imageUrl||r.coverUrl)" loading="lazy" alt="" @error="$event.target.hidden=true">
  <small>{{String(r.createdAt||r.date||'').slice(0,10)}}<span v-if="r.campusLocation"> · {{r.campusLocation}}</span></small>
 </button>
</div><article v-if="tab!=='stories'||bookMode==='edit'" :class="{'book-entry-row':['stories','topics','circles'].includes(tab)}" v-for="(e,i) in entries" :key="e.id||i" class="comment"><h3>{{e.title||e.name}}</h3><div class="tabs"><button @click="act(async()=>{reader=await api('/posts/'+e.id);detail=null})">翻开印记</button><button v-if="tab==='circles'&&detail.canManage" :disabled="busy" @click="detailAction('/circles/'+detail.id+'/posts/'+e.id+'/pin','PUT',{pinned:!e.pinned})">{{e.pinned?'取消置顶':'圈内置顶'}}</button><button v-if="tab==='circles'&&detail.canManage" :disabled="busy" @click="detailAction('/circles/'+detail.id+'/posts/'+e.id,'DELETE')">移出圈子</button><button v-if="tab==='stories'&&bookMode==='edit'&&detail.canEditPosts&&i>0" :disabled="busy" @click="detailAction('/stories/'+detail.id+'/posts','POST',{postId:e.id,sortOrder:i-1})">上移</button><button v-if="tab==='stories'&&bookMode==='edit'&&detail.canEditPosts" :disabled="busy" class="book-danger" @click="confirmRemoval('从故事集移出「'+(e.title||'这篇印记')+'」？',()=>detailAction('/stories/'+detail.id+'/posts','DELETE',{postId:e.id}))">移出故事集</button></div><button v-if="e.author?.id" class="person-link" @click="$person(e.author.id)"><img v-if="e.author.avatarUrl" :src="$mediaSrc(e.author.avatarUrl)" alt="">{{e.author.nickname}}</button><p>{{e.content||e.description}}</p><details class="entry-replies" v-if="e.id&&tab!=='stories'"><summary>互动与评论</summary><post-actions :post-id="String(e.id)"/></details></article>
<footer v-if="tab==='stories'&&bookMode==='edit'&&detail.canManage" class="book-line book-end"><small>删除故事集会保留原始印记</small><button class="book-danger" :disabled="busy" @click="confirmRemoval('确定删除故事集「'+detail.title+'」？原始印记会保留。',()=>mutation('/stories/'+detail.id,'DELETE'))">删除故事集</button></footer></section></div></section>`}
