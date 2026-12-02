const { getServices } = require('../../../../app');

Page({
  data: {
    conversationId: '',
    messages: [],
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
    
    this.loadHistory();
    this.initWebSocket();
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
      this.setData({ messages: history }, () => {
        this.scrollToBottom();
      });
    } catch (err) {
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    }
  },

  initWebSocket() {
    const { ws } = getServices();
    
    this.statusListener = ws.onStatus((res) => {
      const oldState = this.data.status; 
      
      this.setData({ status: res.state });
      
      if (res.state === 'connected' && oldState !== 'connected') {
        this.loadHistory(); 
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

  onSend() {
    const content = String(this.data.inputText || '').trim();
    if (!content) return;

    const { ws } = getServices();
    const reqId = ws.sendChatMessage({
      conversationId: this.data.conversationId,
      messageType: 'TEXT',
      content: content
    });

    if (reqId) {
      this.setData({ inputText: '' });
    } else {
      wx.showToast({ title: '发送失败，连接已断开', icon: 'none' });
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