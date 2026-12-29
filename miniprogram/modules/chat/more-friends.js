// Keep a single copy of a friend even when the list changes between requests.
module.exports=async function moreFriends(http,first){
  const rows=new Map();
  let result=first;
  for(let page=1;;page++){
    const before=rows.size;
    for(const f of result.items || result.list || [])rows.set(String(f.id||f.userId),f);
    if(rows.size===before || !(result.hasMore || page*50<result.total))break;
    result=await http.request({path:'/friends?page='+(page+1)+'&pageSize=50',method:'GET'});
  }
  return Array.from(rows.values());
};
