import {ref,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'
import {mergeRows} from './people.js'

const TYPE_META={
  CAPSULE:{title:'时光胶囊提醒',tag:'时光胶囊',glyph:'✉',tone:'tone-capsule',action:'拆开查看'},
  FRIEND_REQUEST:{title:'好友申请',tag:'好友申请',glyph:'◎',tone:'tone-social',action:'去处理'},
  FRIEND_ACCEPTED:{title:'好友已通过',tag:'好友互动',glyph:'♥',tone:'tone-social',action:'查看好友'},
  FOLLOW:{title:'新增关注',tag:'同频关注',glyph:'✦',tone:'tone-social',action:'查看扉页'},
  COMMENT:{title:'收到新评论',tag:'评论互动',glyph:'✎',tone:'tone-comment',action:'查看印记'},
  REPLY:{title:'收到新回复',tag:'评论回复',glyph:'↩',tone:'tone-comment',action:'查看回复'},
  REACTION:{title:'同频共鸣',tag:'互动回响',glyph:'♥',tone:'tone-like',action:'查看印记'},
  LIKE:{title:'收到点赞',tag:'互动回响',glyph:'♥',tone:'tone-like',action:'查看印记'},
  RATING:{title:'收到星级评分',tag:'印记评分',glyph:'★',tone:'tone-like',action:'查看印记'},
  SCENERY:{title:'校园风物提醒',tag:'风物花信',glyph:'❀',tone:'tone-system',action:'查看风物'}
}

function noticeMeta(row){
  const t=String(row?.type||'').toUpperCase()
  if(TYPE_META[t])return TYPE_META[t]
  if(row?.targetType==='CAPSULE')return TYPE_META.CAPSULE
  if(row?.targetType==='FRIEND_REQUEST')return TYPE_META.FRIEND_REQUEST
  if(row?.targetType==='SCENERY_SPOT')return TYPE_META.SCENERY
  if(row?.targetType==='POST')return {title:'校园印记动态',tag:'印记通知',glyph:'✦',tone:'tone-comment',action:'查看印记'}
  if(row?.targetType==='USER')return {title:'同频同学动态',tag:'社交通知',glyph:'◎',tone:'tone-social',action:'查看资料'}
  return {title:'系统通知',tag:'系统提醒',glyph:'✦',tone:'tone-system',action:'查看详情'}
}

function formatTime(v){
  return String(v||'').replace('T',' ').slice(0,19)
}

export const Notifications={
  emits:['open'],
  setup(props,{emit}){
    const categories=[['','全部'],['INTERACTION','互动'],['COMMENT','评论'],['RELATION','社交'],['SYSTEM','系统'],['CAPSULE','胶囊']]
    const rows=ref([]),category=ref(''),more=ref(false),count=ref(null),error=ref(''),loading=ref(false),writing=ref(false)
    let version=0,page=0
    async function load(append=false){
      const current=++version,next=append?page+1:1
      loading.value=true;error.value=''
      try{
        const path='/notifications?page='+next+'&pageSize=20'+(category.value?'&category='+category.value:'')
        const [data,total]=await Promise.all([api(path),api('/notifications/unread-count').catch(()=>null)])
        if(current!==version)return
        rows.value=mergeRows(append?rows.value:[],items(data))
        more.value=next*20<data.total
        count.value=total?.count??null
        page=next
      }catch(e){if(current===version)error.value=e.message}
      finally{if(current===version)loading.value=false}
    }
    function filter(value){
      category.value=value;rows.value=[];page=0;more.value=false
      return load()
    }
    async function read(row){
      if(writing.value||loading.value)return
      writing.value=true;error.value=''
      try{
        if(!row||!row.isRead){
          const result=await api(row?'/notifications/'+row.id+'/read':'/notifications/read-all',{method:'PUT'})
          count.value=result.unreadCount
          if(row)row.isRead=true
          else await load()
        }
      }catch(e){error.value='已读状态未同步，'+e.message}
      finally{writing.value=false}
      if(row?.targetId)emit('open',row)
    }
    onMounted(()=>load())
    onUnmounted(()=>version++)
    return {categories,category,rows,more,count,error,loading,writing,filter,load,read,noticeMeta,formatTime}
  },
  template:`<div class="web-inbox">
  <div class="contact-subbar">
    <div class="tabs contact-sub-tabs">
      <button type="button" v-for="[value,label] in categories" :key="value" :class="{primary:category===value}" :disabled="writing" @click="filter(value)">{{label}}</button>
    </div>
    <div class="inbox-head-actions">
      <button type="button" class="contact-ghost-btn" :disabled="loading||writing||!count" @click="read()">✓ 全部已读{{count?' ('+count+')':''}}</button>
      <button type="button" class="contact-refresh-btn" :disabled="loading||writing" @click="load()">↻ {{loading?'同步中…':'刷新'}}</button>
    </div>
  </div>

  <div class="contact-subbar compact">
    <strong>通知列表<span v-if="count" class="inbox-unread-inline"> · {{count}} 条未读</span></strong>
  </div>

  <p v-if="error" class="error paper" role="alert">{{error}}</p>
  <p v-if="loading&&!rows.length" class="paper empty" role="status">正在同步校园数据…</p>
  <p v-else-if="!rows.length&&!error" class="paper empty">当前分类暂无通知</p>

  <div v-else class="contact-list">
    <article v-for="r in rows" :key="r.id" class="contact-row notice-row" :class="{unread:!r.isRead}">
      <div class="contact-person">
        <button v-if="r.actor?.id" type="button" class="notice-avatar-btn" @click="$person(r.actor.id)" :aria-label="'查看'+(r.actor.nickname||'同学')+'的资料'">
          <span class="contact-face">
            {{(r.actor.nickname||'同').slice(0,1)}}
            <img v-if="r.actor.avatarUrl" :key="r.actor.avatarUrl" :src="$mediaSrc(r.actor.avatarUrl)" @error="$event.target.hidden=true" alt="">
          </span>
        </button>
        <span v-else class="contact-face notice-system-face" :class="noticeMeta(r).tone" aria-hidden="true">{{noticeMeta(r).glyph}}</span>

        <button type="button" class="notice-main-btn" :disabled="writing||loading" @click="read(r)">
          <span class="contact-label">
            <strong class="notice-heading">
              {{r.actor?.nickname||noticeMeta(r).title}}
              <i v-if="!r.isRead" class="notice-unread-dot" aria-label="未读"></i>
            </strong>
            <small>{{noticeMeta(r).tag}} · {{formatTime(r.createdAt)}} · {{r.isRead?'已读':'未读'}}</small>
            <span>{{r.content}}</span>
          </span>
        </button>
      </div>

      <div class="contact-controls">
        <button v-if="r.targetId" type="button" :class="{primary:!r.isRead}" :disabled="writing||loading" @click="read(r)">{{noticeMeta(r).action}}</button>
        <button v-else-if="!r.isRead" type="button" class="primary" :disabled="writing||loading" @click="read(r)">标为已读</button>
        <button v-if="r.actor?.id" type="button" @click="$person(r.actor.id)">查看资料</button>
      </div>
    </article>
  </div>

  <button v-if="more" class="next-leaf" @click="load(true)" :disabled="writing||loading">{{loading?'正在加载…':(error?'重试加载':'查看更多通知')}} <span aria-hidden="true">⌄</span></button>
  </div>`
}
