export function chatRows(messages,user,conversation,members){
  const byId=new Map(members.map(person=>[String(person.userId??person.id),person]))
  let previous
  return messages.map(m=>{
    const id=String(m.senderId)
    const mine=!!m.senderId && id===String(user?.id)
    const peer=conversation?.peer
    const person=mine?user:id===String(peer?.id)?peer:null
    const member=byId.get(id)
    const name=person?.nickname||member?.nickname||m.senderNickname||m.senderName||person?.username||member?.username||(mine?'我':'校园同学')
    const avatar=person?.avatarUrl||member?.avatarUrl||m.senderAvatarUrl||m.senderAvatar
    const date=(m.createdAt||'').replace('T',' ')
    const current=Date.parse(date.replace(' ','T'))
    const newDay=date.slice(0,10)!==previous?.day
    const stamp=newDay?date.slice(0,16):current-previous.time>=300000?date.slice(11,16):''
    previous={day:date.slice(0,10),time:current}
    return {m,mine,name,avatar,stamp}
  })
}
