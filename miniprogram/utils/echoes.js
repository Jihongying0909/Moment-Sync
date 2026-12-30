const verbs = {COMMENT:'评论',LIKE:'点赞',RESONATE:'同频点赞',WARM:'温暖',FUNNY:'有趣',FUN:'有趣',CHEER:'加油',FOLLOW:'关注'}
function echoes(events,other,name) {
  const rows=[], byKey=new Map(), seen=new Set()
  for(const e of events) {
    if(e.id && seen.has(e.id)) continue
    if(e.id) seen.add(e.id)
    const date=String(e.createdAt||'').replace('T',' ')
    const key=e.postId && date ? [e.postId,e.actorId,date].join('/') : e.id || rows.length
    const theirs=String(e.actorId)===String(other)
    let row=byKey.get(key)
    if(!row) {
      const month=date.slice(0,7)
      row={key:String(key),month:month===(rows[rows.length-1]||{}).group?'':month.replace('-',' 年 ')+(month?' 月':''),group:month,
        time:date.slice(8,10)+(date?' 日 ':'')+date.slice(11,16),who:theirs?name:'我',
        title:e.postId?(e.title||'未命名印记'):(theirs?'关注了我':'关注了'+name),postId:e.postId,actions:[],counts:{}}
      byKey.set(key,row);rows.push(row)
    }
    const action=verbs[e.type]||'互动'
    row.counts[action]=(row.counts[action]||0)+1
    row.actions=Object.keys(row.counts).map(a=>a+(row.counts[a]>1?' ×'+row.counts[a]:''))
  }
  return rows
}
module.exports={echoes}
