// Compatibility path for pre-notebook servers. Input contains only the signed-in user's timeline.
function localStats(posts,now=new Date()){
 const today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
 const dates=[...new Set(posts.map(p=>String(p.eventDate||p.createdAt||'').slice(0,10)).filter(Boolean))].sort()
 const photos=posts.filter(p=>p.imageUrl||(p.media||[]).some(m=>m.type==='IMAGE')).length
 const places=new Set(posts.filter(p=>p.scenerySpotId).map(p=>String(p.scenerySpotId))).size
 const months=new Set(dates.map(s=>s.slice(0,7))).size
 const experience=dates.length*10+photos*2+places*5
 const level=['初遇小拾','校园旅伴','拾光摄影师','记忆收藏家','时光守护者'][[30,80,200,500].filter(t=>experience>=t).length]
 let prev,run=0,longest=0,streak=0
 for(const date of dates){
   const time=Date.parse(date)
   run=time-prev===86400000?run+1:1
   longest=Math.max(longest,run)
   if([0,86400000].includes(Date.parse(today)-time))streak=run
   prev=time
 }
 const prompt=['记住这周最开心的一刻','拍下今天的第一束光','记下路过的一棵树','写给今天遇见的一位同学','收藏一处安静的角落','晒晒今天的校园晚餐','拍一张天空的照片'][now.getDay()]
 return {days:dates.length,today,done:dates.includes(today),level,experience,photos,places,months,longest,streak,prompt,comments:posts.reduce((n,p)=>n+Number(p.commentCount||0),0)}
}

// Read one bounded history page, preserving its cursor even if the filter matches nothing.
async function archivePage(request,path,query,day,images,before,legacy){
 if(!legacy){
   try{return await request(path+'/archive?'+query)}
   catch(err){
     if(![404,405,500].includes(err.statusCode))throw err
   }
 }
 const page=await request(path+'/messages?pageSize=50'+(before?'&beforeId='+encodeURIComponent(before):''))
 const items=page.items.filter(m=>(!day||String(m.createdAt).slice(0,10)===day)&&(!images||m.messageType==='IMAGE'))
 return {items,nextBeforeId:page.nextBeforeId,legacy:true}
}
module.exports={localStats,archivePage}
