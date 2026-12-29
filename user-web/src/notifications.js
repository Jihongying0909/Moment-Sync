import {ref,onMounted,onUnmounted} from 'vue'
import {api,items} from './api.js'
import {mergeRows} from './people.js'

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
    return {categories,category,rows,more,count,error,loading,writing,filter,load,read}
  },
  template:`<section class="paper web-inbox">
  <div class="toolbar"><strong>通知中心 · 全部未读 {{count??'—'}}</strong>
  <button :disabled="loading||writing" @click="load()">刷新</button>
  <button :disabled="loading||writing||count===0" @click="read()">全部已读</button></div>
  <div class="tabs"><button v-for="[value,label] in categories" :key="value" :class="{primary:category===value}" :disabled="writing" @click="filter(value)">{{label}}</button></div>
  <p v-if="error" class="error" role="alert">{{error}}</p>
  <article v-for="r in rows" :key="r.id" :class="{unread:!r.isRead}">
    <button v-if="r.actor?.id" class="person-link" @click="$person(r.actor.id)"><img v-if="r.actor.avatarUrl" :src="$mediaSrc(r.actor.avatarUrl)" alt="">{{r.actor.nickname}}</button>
    <button class="notification-body" :disabled="writing||loading" @click="read(r)"><span>{{r.content}}</span><small>{{r.createdAt}} · {{r.isRead?'已读':'未读'}}</small></button>
  </article>
  <p v-if="loading" role="status">正在读取通知…</p>
  <button v-else-if="more" @click="load(true)" :disabled="writing">{{error?'重试加载':'查看更多通知'}}</button>
  <p v-else-if="!rows.length&&!error">当前分类暂无通知。</p>
  </section>`
}
