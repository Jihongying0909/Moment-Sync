import {echoes} from './echoes.js'
import {mergeRows} from './people.js'
import {ref,onMounted} from 'vue'
import {api,items} from './api.js'
import {PostDetail} from './post-detail.js'
export const UserCard={components:{PostDetail},props:['id','user'],emits:['close','direct'],setup(props,{emit}){const profile=ref(null),posts=ref([]),timeline=ref(null),selected=ref(null),busy=ref(false),error=ref(''),notice=ref('');async function run(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message}finally{busy.value=false}}
const pending=ref('unknown'),wall=ref(false),more=ref(false),photos=ref([])
let page=0, maxId=''
async function loadPosts(append=false){
  const next=append?page+1:1
  const data=await api('/posts?publicOnly=true&authorId='+props.id+'&pageSize=12&page='+next+(append&&maxId?'&maxPostId='+maxId:''))
  const batch=items(data).filter(p=>p.visibility==='PUBLIC'&&String(p.author?.id??p.authorId)===String(props.id))
  if(!append)maxId=batch.map(p=>String(p.id)).sort((a,b)=>b.length-a.length||b.localeCompare(a))[0]||''
  posts.value=mergeRows(append?posts.value:[],batch)
  photos.value=posts.value.flatMap(p=>{
    const urls=(p.media||[]).filter(m=>m.type==='IMAGE').map(m=>m.url)
    if(!urls.length&&p.imageUrl)urls.push(p.imageUrl)
    return urls.map((url,i)=>({key:p.id+'-'+i,id:p.id,url}))
  })
  page=next;more.value=!!data.hasMore||next*12<data.total
}
async function relation(){
  const p=profile.value=await api('/users/'+props.id+'/profile')
  window.dispatchEvent(new CustomEvent('person-change',{detail:{id:String(props.id),friend:p.friend,nickname:p.nickname,avatarUrl:p.avatarUrl,following:p.following}}))
  if(!p.friend && String(props.id)!==String(props.user?.id)){
    pending.value='unknown'
    pending.value=await api('/users/'+props.id+'/pending-request')
  }
}
async function load(){
  const result=await Promise.allSettled([relation(),loadPosts()])
  const failed=result.find(r=>r.status==='rejected')
  if(failed)throw failed.reason
}
onMounted(()=>run(load));async function follow(){await run(async()=>{await api('/users/'+props.id+'/follow',{method:profile.value.following?'DELETE':'POST'});await relation()})}async function friend(){if(pending.value!=="none")return;await run(async()=>{await api('/friends/requests',{method:'POST',data:{receiverId:String(props.id),message:'你好，希望与你成为校园好友'}});pending.value='outgoing';notice.value='好友申请已发送'})}let events=[],pairPage=0
const morePair=ref(false),album=ref(null)
async function createAlbum(){
 if(!profile.value.friend||busy.value||album.value)return
 if(!window.confirm('新建一本非公开故事集，并邀请「'+profile.value.nickname+'」共同编辑？不会自动收录任何印记。'))return
 await run(async()=>{
   album.value=await api('/stories',{method:'POST',data:{title:'我和'+profile.value.nickname+'的回忆册',visibility:'PRIVATE',collaboratorIds:[String(props.id)],postIds:[]}})
   notice.value='已创建，请在拾光记忆馆的故事集中收录印记。'
 })
}
async function pair(append=false){
 if(!append && timeline.value){timeline.value=null;return}
 await run(async()=>{
   const next=append?pairPage+1:1
   const data=await api('/social/dual-timeline/'+props.id+'?page='+next+'&pageSize=20')
   events=(append?events:[]).concat(data.events||[])
   timeline.value=echoes(events,props.id,profile.value.nickname)
   pairPage=next
   morePair.value=events.length<data.eventCount && data.events.length>0
 })
}
async function open(id){await run(async()=>selected.value=await api('/posts/'+id))}return{wall,more,photos,loadPosts,relation,pending,load,run,profile,posts,timeline,selected,busy,error,notice,follow,friend,pair,morePair,album,createAlbum,open,emit}},template:`<div class="overlay" @click.self="emit('close')"><section class="paper detail user-reader" role="dialog" aria-modal="true" aria-label="同学的扉页"><button class="close" @click="emit('close')">×</button><p v-if="error" class="error" role="alert">{{error}} <button :disabled="busy" @click="run(()=>profile&&posts.length&&more?loadPosts(true):load())">重试</button></p><p v-if="notice" class="notice">{{notice}}</p><template v-if="profile"><div class="post-reader-author"><img v-if="profile.avatarUrl" :src="$mediaSrc(profile.avatarUrl)" alt=""><span v-else class="post-reader-initial">{{(profile.nickname||'光').slice(0,1)}}</span><div><h2>{{profile.nickname}}</h2><small>{{profile.followingCount}} 关注 · {{profile.followerCount}} 粉丝 · {{profile.friendCount}} 好友</small></div></div><p>{{profile.bio||'留白也是一种校园生活。'}}</p><div class="post-reader-tags"><span v-for="t in profile.interests" :key="t.id"># {{t.name}}</span><span>同频度 {{profile.similarityPercent||0}}%</span></div><div class="post-reader-tools" v-if="String(id)!==String(user?.id)"><button @click="follow" :disabled="busy">{{profile.following?'取消关注':'关注同学'}}</button><button v-if="!profile.friend && pending==='unknown'" @click="run(relation)" :disabled="busy">重查申请状态</button><button v-else-if="!profile.friend" @click="friend" :disabled="busy||pending!=='none'">{{pending==='outgoing'?'等待对方通过':pending==='incoming'?'请在好友申请中处理':'添加好友'}}</button><button @click="emit('direct',{id, nickname:profile.nickname, avatarUrl:profile.avatarUrl})">{{profile.friend?'发消息':'✉ 私聊'}}</button><button v-if="profile.friend||profile.mutual" @click="pair()" :aria-expanded="!!timeline" :disabled="busy">{{timeline?'收起双人时光轴':'我们的双人时光轴'}}</button></div>
<section class="duo-log" v-if="timeline">
<h3>我们一起留下的回响</h3>
<button class="link" v-if="profile.friend" @click="createAlbum" :disabled="busy||!!album">{{album?'已收入故事集':'＋ 共建双人回忆册'}}</button>
<p v-if="!timeline.length" class="muted">还没有共同互动，先留下一句问候吧。</p>
<template v-for="t in timeline" :key="t.key">
<h4 v-if="t.month">{{t.month}}</h4>
<div class="duo-moment"><time>{{t.time}}</time><div><small>{{t.who}} · {{t.actions.join(' · ')}}</small>
<button v-if="t.postId" @click="open(t.postId)" :disabled="busy">{{t.title}}　›</button>
<strong v-else>{{t.title}}</strong></div></div></template>
<button v-if="morePair" class="next-leaf" @click="pair(true)" :disabled="busy">更早的回响</button></section>
<div class="tabs"><button :class="{primary:!wall}" @click="wall=false">公开印记</button><button :class="{primary:wall}" @click="wall=true">照片墙</button></div>
<div class="photo-wall" v-if="wall"><button v-for="p in photos" :key="p.key" @click="open(p.id)"><img :src="$mediaSrc(p.url)" loading="lazy" alt="查看原帖"></button><small v-if="!photos.length">当前印记暂无照片</small></div><template v-else><article v-for="p in posts" :key="p.id" class="profile-entry"><button @click="open(p.id)">
<img v-if="p.imageUrl" :src="$mediaSrc(p.imageUrl)" loading="lazy" alt="">
<span><small v-if="p.createdAt">{{String(p.createdAt).slice(0,10)}}</small><strong>{{p.title||'未命名印记'}}</strong><span v-if="p.content">{{p.content}}</span></span>
<span aria-label="翻开印记">↗</span></button></article><p v-if="!posts.length" class="muted">暂时没有可见的校园印记。</p></template><button class="next-leaf" v-if="more" :disabled="busy" @click="run(()=>loadPosts(true))">{{busy?'正在加载…':'再翻一页'}}<span aria-hidden="true">⌄</span></button></template><p v-else-if="!error" class="muted">正在翻开扉页…</p></section><post-detail v-if="selected" :post="selected" :user="user" @close="selected=null" @direct="emit('direct',$event)" @updated="selected=null;run(()=>loadPosts())"/></div>`}
