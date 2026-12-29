// Older servers reject tab=friends. Filter only visible posts returned by the server.
export async function feed(api,query,cache){
 const params=new URLSearchParams(query)
 if(params.get('tab')!=='friends')return api('/posts'+query)
 const page=Number(params.get('page')),size=Number(params.get('pageSize'))
 if(page===1||!cache.ids){
   try{return await api('/posts'+query)}
   catch(e){if(!e.message.includes('未知首页分栏'))throw e}
   const ids=new Set()
   for(let i=1;;i++){
     const result=await api('/friends?page='+i+'&pageSize=50')
     for(const friend of result.items)ids.add(String(friend.id))
     if(!result.items.length||i*50>=result.total)break
   }
   Object.assign(cache,{ids,rows:[],next:1,more:!!ids.size})
 }
 params.set('tab','latest')
 params.set('pageSize','50')
 const end=page*size
 while(cache.more&&cache.rows.length<=end){
   params.set('page',String(cache.next))
   const data=await api('/posts?'+params)
   cache.rows.push(...data.items.filter(p=>cache.ids.has(String(p.author?.id))))
   cache.more=data.items.length>0&&cache.next*50<data.total
   cache.next++
 }
 return {items:cache.rows.slice(end-size,end),total:cache.rows.length}
}
