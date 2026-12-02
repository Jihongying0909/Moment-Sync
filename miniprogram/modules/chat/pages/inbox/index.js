// 消息中心 Tab 宿主入口（预留给郑凯柔继续扩展好友单聊/群聊窗口与四类通知详情）。
// 已对齐后端 PR #14 会话与通知数据结构，并接入公共 ws 实时状态、权威未读同步与一键已读。

const { getServices } = require('../../../../app');

const WS_LABELS = {
  connected: '实时在线',
  connecting: '连接中…',
  authenticating: '认证中…',
  reconnecting: '断线重连中…',
  polling: '轮询同步中',
  idle: '待连接',
  closed: '未连接'
};

const NOTIFICATION_TITLES = {
  FOLLOW: '新的关注',
  FRIEND_REQUEST: '好友申请',
  FRIEND_ACCEPTED: '已成为好友',
  COMMENT: '新评论',
  REPLY: '新回复',
  RATING: '收到评分',
  RESONATE: '同频共鸣',
  WARM: '暖心回响',
  FUNNY: '好笑回响',
  CHEER: '加油回响',
  FAVORITE: '收到收藏',
  REACTION: '时光回响',
  REPORT_RESOLVED: '举报处理结果',
  CAPSULE_UNLOCKED: '时光胶囊已解封'
};

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

function formatConversationTitle(item) {
  if (!item || typeof item !== 'object') return '校园会话';
  if (item.type === 'DIRECT' && item.peer && item.peer.nickname) {
    return String(item.peer.nickname);
  }
  return String(item.name || item.title || (item.peer && item.peer.nickname) || item.peerNickname || '校园会话');
}

function formatLastMessage(item) {
  if (!item || typeof item !== 'object') return '暂无新消息';
  if (typeof item.lastMessagePreview === 'string' && item.lastMessagePreview.trim()) {
    return item.lastMessagePreview;
  }
  const msg = item.lastMessage;
  if (!msg) return '暂无新消息';
  if (typeof msg === 'string') return msg;
  if (typeof msg === 'object') {
    const msgType = String(msg.messageType || msg.message_type || 'TEXT').toUpperCase();
    if (msgType === 'IMAGE') return '[图片]';
    if (msgType === 'POST_CARD') {
      return msg.cardAvailable && msg.postCard && msg.postCard.title
        ? `[印记] ${msg.postCard.title}`
        : (msg.content || '[印记卡片]');
    }
    return String(msg.content || '暂无新消息');
  }
  return '暂无新消息';
}

function formatNotificationTitle(item) {
  if (!item || typeof item !== 'object') return '站内通知';
  if (item.title) return String(item.title);
  const type = String(item.type || '').toUpperCase();
  return NOTIFICATION_TITLES[type] || type || '站内通知';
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
    this._visible = false;
    const { ws, unread } = getServices();
    this._unsubWs = ws ? ws.onStatus((status) => {
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
    }) : null;
    this._unsubWsMsg = ws ? ws.onMessage((frame) => {
      if (!this._visible || !this.data.authenticated || this.data.loading) return;
      const type = String((frame && frame.type) || '').toUpperCase();
      if (type === 'MESSAGE' || type === 'CONVERSATIONS_CHANGED') {
        if (this.data.activeTab === 'conversations') {
          this.loadActiveList();
        }
      } else if (type === 'NOTIFICATION_UNREAD_COUNT') {
        if (this.data.activeTab === 'notifications') {
          this.loadActiveList();
        }
      } else if (type === 'AUTH_OK') {
        this.loadAll();
      }
    }) : null;
    this._unsubUnread = unread ? unread.subscribe((snapshot) => {
      this.setData({
        chatUnread: snapshot.chatUnread,
        notificationUnread: snapshot.notificationUnread
      });
    }) : null;
  },

  onHide() {
    this._visible = false;
  },

  onUnload() {
    this._visible = false;
    if (this._unsubWs) this._unsubWs();
    if (this._unsubWsMsg) this._unsubWsMsg();
    if (this._unsubUnread) this._unsubUnread();
  },

  onShow() {
    this._visible = true;
    const { auth, ws, unread } = getServices();
    const authenticated = auth.isAuthenticated();
    this.setData({ authenticated });
    if (ws) {
      const status = ws.getStatus();
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
      if (authenticated && status.state !== 'connected' && status.state !== 'connecting' && status.state !== 'authenticating') {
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

  loadActiveList() {
    const { auth, http } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();

    this.setData({ loading: true, error: '' });
    const reqPath = this.data.activeTab === 'notifications'
      ? '/notifications'
      : '/chats/conversations';

    return http.request({ path: reqPath, method: 'GET', authRequired: true })
      .then((res) => {
        const list = normalizeList(res);
        if (this.data.activeTab === 'notifications') {
          this.setData({
            notifications: list.map((item) => ({
              id: String(item.id || ''),
              title: formatNotificationTitle(item),
              content: String(item.content || ''),
              createdAt: String(item.createdAt || item.created_at || ''),
              isRead: Boolean(item.isRead ?? item.is_read)
            }))
          });
        } else {
          this.setData({
            conversations: list.map((item) => ({
              id: String(item.id || item.conversationId || ''),
              title: formatConversationTitle(item),
              type: String(item.type || 'DIRECT'),
              lastMessage: formatLastMessage(item),
              unreadCount: Number(item.unreadCount ?? item.unread_count ?? 0)
            }))
          });
        }
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '消息接口暂未就绪，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  loadAll() {
    const { auth, unread } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();
    return Promise.all([
      this.loadActiveList(),
      unread ? unread.refresh().catch(() => {}) : Promise.resolve()
    ]);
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
  },

  // 新增：点击会话卡片跳转到聊天室
  goToChatRoom(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    wx.navigateTo({
      url: `/modules/chat/pages/room/index?id=${id}`
    });
  }

});
