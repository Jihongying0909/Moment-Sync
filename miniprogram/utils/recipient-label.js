function recipientLabel(room) {
  const clean = value => String(value == null ? '' : value).trim()
  const id = clean(room.id || room.conversationId)
  const name = clean(room.name) || clean(room.title)
  if (room.type === 'GROUP') return '群聊 · ' + (name || '未命名群聊') + ' · #' + id
  const peer = room.peer || {}
  const nickname = clean(peer.nickname) || clean(room.peerNickname) || name || '同学'
  const number = clean(peer.id || room.peerId)
  return nickname + (number ? ' · 拾光号 ' + number : ' · 私聊 #' + id)
}
module.exports = recipientLabel
