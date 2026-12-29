export const roomName=r=>r.peer?.nickname||r.name||r.title||(r.type==='GROUP'?'校园群聊':'校园同学')
export function preview(m){
 if(!m)return '还没有消息'
 if(typeof m==='string')return m
 if(m.messageType==='IMAGE')return '[图片]'
 if(m.messageType==='POST_CARD')return '[分享印记] '+(m.postCard?.title||'')
 if(m.messageType==='POSTCARD'){
   try{return '[明信片] '+(JSON.parse(m.content)?.blessingText||'')}catch{return '[校园明信片]'}
 }
 return m.content||''
}
export function filterRooms(rows,term,mode,pins){
 const key=term.trim().toLowerCase()
 return rows.filter(r=>(mode==='all'||(mode==='unread'?r.unreadCount>0:r.type===mode))&&
   [roomName(r),r.peer?.username,preview(r.lastMessage)].some(s=>s?.toLowerCase().includes(key)))
   .sort((a,b)=>Number(pins.includes(String(b.id)))-Number(pins.includes(String(a.id))))
}
export async function fetchPages(request,path){
 const all=new Map()
 for(let page=1;;page++){
   const data=await request(path+(path.includes('?')?'&':'?')+'page='+page+'&pageSize=50')
   const prev=all.size
   for(const item of data.items)all.set(String(item.id),item)
   if(!data.items.length||page*50>=data.total||all.size===prev||(!data.total&&!data.hasMore))return [...all.values()]
 }
}
export function roomTime(date){
 if(!date)return ''
 const d=new Date()
 const today=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
 return date.startsWith(today)?date.slice(11,16):date.slice(5,10).replace('-','/')
}
