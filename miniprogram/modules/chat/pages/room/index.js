const { getServices } = require('../../../../app');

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
    if (this.wsListener) this.wsListener();
    if (this.statusListener) this.statusListener();
  },

  async loadHistory() {
    const { http } = getServices();
    try {
      const res = await http.request({
        path: `/chats/conversations/${this.data.conversationId}/messages?pageSize=20`,
        method: 'GET'
      });
      const history = (res.items || []).reverse();
      const ids = new Set(history.map(msg => msg.id));
      const live = this.data.messages.filter(msg => !ids.has(msg.id));
      this.setData({ messages: history.concat(live) }, () => {
        this.markAsRead();
        this.scrollToBottom();
      });
    } catch (err) {
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    }
  },

  initWebSocket() {
    const { ws } = getServices();

    this.setData({ status: ws.getStatus().state });
    this.statusListener = ws.onStatus((res) => {
      this.setData({ status: res.state });
      if (res.state === 'closed') {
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
