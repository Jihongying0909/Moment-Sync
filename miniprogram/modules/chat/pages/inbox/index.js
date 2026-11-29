// 消息中心 Tab 宿主入口（预留给郑凯柔继续扩展好友单聊/群聊窗口与四类通知详情）。
// 已接入公共 ws 实时状态、unread 未读计数与一键已读，不内置任何演示假数据。

const { getServices } = require('../../../../app');

const WS_LABELS = {
  connected: '实时在线',
  connecting: '连接中…',
  reconnecting: '断线重连中…',
  polling: '轮询同步中',
  idle: '待连接',
  closed: '未连接'
};

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

Page({
  data: {
    activeTab: 'conversations',
    authenticated: false,
    wsState: 'idle',
    wsLabel: '待连接',
    chatUnread: 0,
    notificationUnread: 0,
    conversations: [],
    notifications: [],
    loading: false,
    error: ''
  },

  onLoad() {
    const { ws, unread } = getServices();
    this._unsubWs = ws ? ws.onStatus((status) => {
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
    }) : null;
    this._unsubUnread = unread ? unread.subscribe((snapshot) => {
      this.setData({
        chatUnread: snapshot.chatUnread,
        notificationUnread: snapshot.notificationUnread
      });
    }) : null;
  },

  onUnload() {
    if (this._unsubWs) this._unsubWs();
    if (this._unsubUnread) this._unsubUnread();
  },

  onShow() {
    const { auth, ws, unread } = getServices();
    const authenticated = auth.isAuthenticated();
    this.setData({ authenticated });
    if (ws) {
      const status = ws.getStatus();
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
      if (authenticated && status.state !== 'connected' && status.state !== 'connecting') {
        ws.connect();
      }
    }
    if (unread) {
      const snapshot = unread.getState();
      this.setData({
        chatUnread: snapshot.chatUnread,
        notificationUnread: snapshot.notificationUnread
      });
      unread.syncTabBarBadge();
    }
    if (authenticated) {
      this.loadAll();
    } else {
      this.setData({ conversations: [], notifications: [], error: '' });
    }
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadAll()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchTab(event) {
    const tab = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    this.setData({ activeTab: tab, error: '' });
    if (this.data.authenticated) {
      this.loadAll();
    }
  },

  loadAll() {
    const { auth, http, unread } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();

    this.setData({ loading: true, error: '' });
    const reqPath = this.data.activeTab === 'notifications'
      ? '/notifications'
      : '/chats/conversations';

    return Promise.all([
      http.request({ path: reqPath, method: 'GET', authRequired: true })
        .then((res) => {
          const list = normalizeList(res);
          if (this.data.activeTab === 'notifications') {
            this.setData({
              notifications: list.map((item) => ({
                id: String(item.id || ''),
                title: String(item.title || item.type || '站内通知'),
                content: String(item.content || ''),
                createdAt: String(item.createdAt || item.created_at || ''),
                isRead: Boolean(item.isRead ?? item.is_read)
              }))
            });
          } else {
            this.setData({
              conversations: list.map((item) => ({
                id: String(item.id || item.conversationId || ''),
                title: String(item.title || item.name || item.peerNickname || '校园会话'),
                type: String(item.type || 'DIRECT'),
                lastMessage: String(item.lastMessagePreview || item.lastMessage || '暂无新消息'),
                unreadCount: Number(item.unreadCount ?? item.unread_count ?? 0)
              }))
            });
          }
        })
        .catch((err) => {
          this.setData({ error: (err && err.message) || '消息接口暂未就绪，请稍后重试' });
        }),
      unread ? unread.refresh().catch(() => {}) : Promise.resolve()
    ]).finally(() => {
      this.setData({ loading: false });
    });
  },

  onMarkAllRead() {
    const { unread } = getServices();
    if (!unread) return;
    unread.markAllNotificationsRead()
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已全部标为已读', icon: 'none' });
        }
        this.loadAll();
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
        }
      });
  },

  onGoLogin() {
    const { auth, router } = getServices();
    auth.saveRedirect(router.ROUTES.CHAT);
    return router.openLogin();
  }
});
