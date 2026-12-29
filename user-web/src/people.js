import {ref, onMounted, onUnmounted} from 'vue'
import {api,items} from './api.js'

export function mergeRows(old, incoming) {
  const rows = new Map()
  for(const r of [...old,...incoming]) rows.set(r.id==null&&r.userId==null ? Symbol() : String(r.id??r.userId),r)
  return [...rows.values()]
}


export async function followers(rows, owner, request=api) {
  if(rows.every(r=>typeof r.followed==='boolean')) return rows
  const ids=new Set()
  for(let page=1; ;page++){
    const data=await request('/users/'+owner+'/following?page='+page+'&pageSize=50')
    const before=ids.size, batch=items(data)
    batch.forEach(u=>ids.add(String(u.id??u.userId)))
    if(page*50>=data.total || (!data.hasMore && batch.length<50)) break
    if(before===ids.size) throw Error('未能读取关注状态，请重试')
  }
  return rows.map(r=>({...r,followed:r.followed??ids.has(String(r.id??r.userId))}))
}

export const PeopleSearch={props:['initial'],emits:['open'],setup(props,{emit}){
  const term=ref(props.initial||''),rows=ref([]),busy=ref(false),error=ref(''),more=ref(false),searched=ref(false)
  let serial=0,page=0
  function reset(){serial++;page=0;rows.value=[];error.value='';more.value=searched.value=busy.value=false}
  async function search(append=false){
    if(!term.value.trim()||busy.value)return
    const version=++serial,next=append?page+1:1
    busy.value=true;error.value=''
    try{
      const data=await api('/users/search?keyword='+encodeURIComponent(term.value.trim())+'&page='+next)
      if(version!==serial)return
      rows.value=mergeRows(append?rows.value:[],items(data))
      page=next;more.value=data.hasMore??(rows.value.length<data.total);searched.value=true
    }catch(e){if(version===serial)error.value=e.message}
    finally{if(version===serial)busy.value=false}
  }
  function update({detail}){rows.value=rows.value.map(r=>String(r.id)===detail.id?{...r,...detail}:r)}
  onMounted(()=>{window.addEventListener('person-change',update);if(term.value)search()})
  onUnmounted(()=>window.removeEventListener('person-change',update))
  return {emit,term,rows,busy,error,more,searched,search,reset}
},template:`<section class="paper people-search">
<form @submit.prevent="search()"><input type="search" v-model="term" maxlength="64" @input="reset" placeholder="输入账号或昵称，找一位同学" aria-label="账号或昵称"><button class="primary" :disabled="busy||!term.trim()">找人</button></form>
<p v-if="error" class="error">{{error}}</p><p v-else-if="searched&&!rows.length">没有找到其他同学，试试账号前缀或部分昵称。</p>
<button class="person-result" v-for="r in rows" :key="r.id" @click="emit('open',String(r.id))">
<img v-if="r.avatarUrl" :src="$mediaSrc(r.avatarUrl)" alt=""><span v-else class="initial">{{r.nickname?.slice(0,1)||'光'}}</span>
<strong>{{r.nickname}}</strong><small>{{r.exactAccount?'账号匹配 · ':''}}拾光号 {{r.id}}</small><span>{{r.friend?'已是好友':'查看资料'}} →</span></button>
<button v-if="more" :disabled="busy" @click="search(true)">更多结果</button></section>`}
