const { getServices } = require('../../../../app');

function compareMessageIds(first, second) {
  return first.length - second.length || first.localeCompare(second);
}

Page({
  data: {
    conversationId: '',
    messages: [],
    sending: false,
    inputText: '',
    status: 'connecting',
    myId: '',
    scrollIntoView: ''
  },

  wsListener: null,
  statusListener: null,
  historyRequestId: 0,
  latestHistoryId: '',

  onLoad(options) {
    const { auth } = getServices();
    const user = auth.getUser() || {};

    if (!options.id) {
      wx.showToast({ title: '缺少会话ID', icon: 'none' });
      return wx.navigateBack();
    }
    this.setData({ conversationId: options.id, myId: String(user.id) });

    this.initWebSocket();
    return this.loadHistory();
  },

  onUnload() {
    this.historyRequestId++;
    if (this.wsListener) this.wsListener();
    if (this.statusListener) this.statusListener();
  },

  async loadHistory() {
    const { http } = getServices();
    const requestId = ++this.historyRequestId;
    const previousHistoryId = this.latestHistoryId;
    const path = `/chats/conversations/${this.data.conversationId}/messages?pageSize=20`;
    try {
      const history = [];
      let beforeId = '';
      do {
        const res = await http.request({
          path: beforeId ? `${path}&beforeId=${beforeId}` : path,
          method: 'GET'
        });
        if (requestId !== this.historyRequestId) return;
        history.push(...(res.items || []));
        if (!previousHistoryId || !res.hasMore || !res.nextBeforeId) break;
        beforeId = String(res.nextBeforeId);
      } while (compareMessageIds(beforeId, previousHistoryId) > 0);

      if (history.length) this.latestHistoryId = String(history[0].id);
      const messagesById = new Map(this.data.messages.map(msg => [String(msg.id), msg]));
      for (const message of history) messagesById.set(String(message.id), message);
      const messages = [...messagesById.values()]
        .sort((first, second) => compareMessageIds(String(first.id), String(second.id)));
      this.setData({ messages }, () => {
        this.markAsRead();
        this.scrollToBottom();
      });
    } catch (err) {
      if (requestId !== this.historyRequestId) return;
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    }
  },

  initWebSocket() {
    const { ws } = getServices();

    this.setData({ status: ws.getStatus().state });
    this.statusListener = ws.onStatus((res) => {
      const previousState = this.data.status;
      this.setData({ status: res.state });
      if (res.state === 'connected' && previousState !== 'connected') {
        this.loadHistory();
      } else if (res.state === 'closed') {
        wx.showToast({ title: '无法连接聊天服务器', icon: 'none' });
      }
    });

    this.wsListener = ws.onMessage((frame) => {
      if (frame.type === 'MESSAGE') {
        if (frame.data && String(frame.data.conversationId) === String(this.data.conversationId)) {
          this.appendMessage(frame.data);
        }
      } else if (frame.type === 'AUTH_OK') {
        this.markAsRead();
      }
    });

    ws.connect();
  },

  appendMessage(msg) {
    const exists = this.data.messages.find(m => String(m.id) === String(msg.id));
    if (exists) return;

    this.setData({
      messages: [...this.data.messages, msg]
    }, () => {
      this.scrollToBottom();
      this.markAsRead();
    });
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value });
  },

  async onSend() {
    const content = this.data.inputText.trim();
    if (!content || this.data.sending) return;

    this.setData({ sending: true });
    try {
      const message = await getServices().http.request({
        path: `/chats/conversations/${this.data.conversationId}/messages`,
        method: 'POST',
        data: { messageType: 'TEXT', content }
      });
      this.appendMessage(message);
      this.setData({ inputText: '' });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ sending: false });
    }
  },

  markAsRead() {
    const msgs = this.data.messages;
    if (msgs.length === 0) return;
    const lastMsg = msgs[msgs.length - 1];
    const { ws } = getServices();
    ws.sendRead({
      conversationId: this.data.conversationId,
      lastReadMessageId: lastMsg.id
    });
  },

  scrollToBottom() {
    const msgs = this.data.messages;
    if (msgs.length === 0) return;
    const lastId = `msg-${msgs[msgs.length - 1].id}`;
    this.setData({ scrollIntoView: lastId });
  }
});
