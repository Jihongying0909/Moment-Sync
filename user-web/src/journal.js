export const dayOf=p=>String(p.eventDate||p.createdAt||'').slice(0,10)
const pad=n=>String(n).padStart(2,'0')
export const localDay=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
export function monthGrid(month){
 const [y,m]=month.split('-').map(Number)
 const first=new Date(y,m-1,1),offset=(first.getDay()+6)%7
 const count=new Date(y,m,0).getDate()
 return Array.from({length:Math.ceil((offset+count)/7)*7},(_,i)=>
   i<offset||i>=offset+count?'':month+'-'+pad(i-offset+1))
}
export function byDay(posts){
 const days=new Map()
 for(const p of posts){
   const date=dayOf(p)
   if(!date)continue
   if(!days.has(date))days.set(date,[])
   days.get(date).push(p)
 }
 return days
}
export function trail(posts,spots){
 const lookup=new Map(spots.map(s=>[String(s.id),s]))
 const seen=new Map()
 for(const p of [...posts].sort((a,b)=>dayOf(a).localeCompare(dayOf(b))||String(a.createdAt).localeCompare(String(b.createdAt)))){
   const id=String(p.scenerySpotId)
   if(!lookup.has(id))continue
   if(!seen.has(id))seen.set(id,{...lookup.get(id),visits:[]})
   seen.get(id).visits.push(p)
 }
 return [...seen.values()]
}
export function awards(posts){
 const days=[...byDay(posts).keys()].sort()
 let longest=0,run=0,prev
 for(const day of days){
   const now=Date.parse(day)
   run=now-prev===86400000?run+1:1
   longest=Math.max(longest,run)
   prev=now
 }
 return [
  ['✎','初次落笔','发布印记',posts.length,1],
  ['☀','三日晴','连续记录天数',longest,3],
  ['▧','光影收藏家','带图印记',posts.filter(p=>p.imageUrl||p.media?.some(m=>m.type==='IMAGE')).length,10],
  ['⚑','校园漫游家','记录不同风物点',new Set(posts.filter(p=>p.scenerySpotId).map(p=>String(p.scenerySpotId))).size,10],
  ['✉','回声信箱','印记收到的评论',posts.reduce((n,p)=>n+Number(p.commentCount||0),0),20],
  ['✿','四季手账','有记录的月份',new Set(days.map(d=>d.slice(0,7))).size,12]
 ]
}
