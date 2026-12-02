const { getServices } = require('../../../app');

Page({
  data: {
    conversationId: '',
    messages: [],
    inputText: '',
    scrollTop: 0
  },

  onLoad(options) {
    if (options.id) {
      this.setData({ conversationId: options.id });
      this.loadHistory();
      this.listenWs();
    }
  },

  onUnload() {
    // 离开页面时移除 WebSocket 监听（取决于你们 ws.js 的封装，这里以常规方式举例）
    // 如果 ws.js 没提供 off 方法，忽略这行，不影响使用
  },

  // 加载历史消息
  async loadHistory() {
    const { http } = getServices();
    try {
      const res = await http.request({
        path: `/chats/conversations/${this.data.conversationId}/messages?pageSize=50`,
        method: 'GET'
      });
      // 历史消息是倒序的，需要反转一下让最新的在下面
      const msgList = (res.items || []).reverse();
      this.setData({ messages: msgList }, () => this.scrollToBottom());
    } catch (err) {
      wx.showToast({ title: '获取历史记录失败', icon: 'none' });
    }
  },

  // 监听 WebSocket 发来的新消息
  listenWs() {
    const { ws } = getServices();
    ws.onMessage((frame) => {
      if (frame.type === 'MESSAGE' && frame.data && frame.data.conversationId === this.data.conversationId) {
        const newMsg = frame.data;
        // 避免重复添加自己发的消息
        if (this.data.messages.find(m => m.id === newMsg.id)) return;
        this.setData({
          messages: [...this.data.messages, newMsg]
        }, () => this.scrollToBottom());
      }
    });
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value });
  },

  // 发送消息
  async sendMsg() {
    const text = this.data.inputText.trim();
    if (!text) return;

    // 清空输入框
    this.setData({ inputText: '' });

    const { ws, http } = getServices();
    
    // 方案A：优先走 WebSocket 发送
    // ws.send({ type: 'SEND', requestId: Date.now().toString(), conversationId: this.data.conversationId, messageType: 'TEXT', content: text });
    
    // 方案B：为了今天必定能跑通，我们先用 HTTP 发送（文档里说了支持 HTTP 兜底）
    try {
      const res = await http.request({
        path: `/chats/conversations/${this.data.conversationId}/messages`,
        method: 'POST',
        data: { messageType: 'TEXT', content: text }
      });
      
      // 发送成功后，手动把自己的消息塞进列表
      this.setData({
        messages: [...this.data.messages, res]
      }, () => this.scrollToBottom());

    } catch (err) {
      wx.showToast({ title: '发送失败', icon: 'none' });
    }
  },

  // 滚动到底部
  scrollToBottom() {
    this.setData({ scrollTop: 999999 });
  }
});