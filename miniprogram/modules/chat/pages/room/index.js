const { getServices } = require('../../../../app');

Page({
  data: {
    conversationId: '',
    messages: [],
    inputText: '',
    status: 'connecting' // connecting | connected | disconnected
  },

  wsListener: null,
  statusListener: null,

  onLoad(options) {
    if (!options.id) {
      wx.showToast({ title: '缺少会话ID', icon: 'none' });
      return wx.navigateBack();
    }
    this.setData({ conversationId: options.id });
    
    // 1. 加载历史消息
    this.loadHistory();

    // 2. 初始化并连接 WebSocket
    this.initWebSocket();
  },

  onUnload() {
    // 页面卸载时清理监听器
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
      // 历史消息是倒序的，我们反转一下变成正序显示
      const history = (res.items || []).reverse();
      this.setData({ messages: history });
      this.scrollToBottom();
    } catch (err) {
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    }
  },

  initWebSocket() {
    const { ws } = getServices();
    
    // 监听连接状态
    this.statusListener = ws.onStatus((res) => {
      this.setData({ status: res.state });
    });

    // 监听消息
    this.wsListener = ws.onMessage((frame) => {
      // 收到服务端的各种帧
      if (frame.type === 'MESSAGE') {
        // 收到新消息（包括自己发的别人发的，但 ACK 已经处理了的就不处理）
        this.appendMessage(frame.data);
      } else if (frame.type === 'AUTH_OK') {
        // 认证成功，可以标记已读
        this.markAsRead();
      }
    });

    // 建立连接（ws.js 内部会自动处理首帧 AUTH）
    ws.connect();
  },

  appendMessage(msg) {
    // 防止重复插入（ACK 和 MESSAGE 可能都会发过来，通过 id 去重）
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
    
    // 调用 ws.js 封装的发送方法
    const reqId = ws.sendChatMessage({
      conversationId: this.data.conversationId,
      messageType: 'TEXT',
      content: content
    });

    if (reqId) {
      // 发送成功，清空输入框（真正的显示靠服务端的 ACK 或 MESSAGE 推送）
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
    // 滚动到底部
    wx.createSelectorQuery()
      .select('#scroll-view')
      .node()
      .exec((res) => {
        if (res[0] && res[0].node) {
          res[0].node.scrollTo({ top: 999999, animated: true });
        }
      });
  }
});