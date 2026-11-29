// 全局未读计数与「消息」TabBar 角标同步服务。
// 统一汇总聊天会话未读数与站内通知未读数，并在登出时清零。

const DEFAULT_CHAT_TAB_INDEX = 2;

function toNonNegativeInt(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

function formatBadgeText(count) {
  const n = toNonNegativeInt(count);
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}

function sumConversationUnread(payload) {
  if (!payload) return 0;
  if (typeof payload.unreadTotal === 'number') return toNonNegativeInt(payload.unreadTotal);
  const list = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload.items) ? payload.items : (Array.isArray(payload.list) ? payload.list : []));
  return list.reduce((sum, item) => {
    if (!item || typeof item !== 'object') return sum;
    return sum + toNonNegativeInt(item.unreadCount ?? item.unread_count ?? 0);
  }, 0);
}

function extractNotificationUnread(payload) {
  if (!payload || typeof payload !== 'object') {
    return { total: 0, byCategory: {} };
  }
  const direct = payload.unreadCount ?? payload.unread_count ?? payload.unreadTotal ?? payload.totalUnread;
  const byCategory = {};
  const rawCats = payload.byCategory || payload.categoryCounts || payload.categories;
  if (rawCats && typeof rawCats === 'object') {
    for (const [key, val] of Object.entries(rawCats)) {
      byCategory[key] = toNonNegativeInt(val);
    }
  }
  if (direct !== undefined) {
    return { total: toNonNegativeInt(direct), byCategory };
  }
  const items = Array.isArray(payload.items) ? payload.items : (Array.isArray(payload) ? payload : []);
  const unreadItems = items.filter((item) => item && item.isRead === false || item && item.is_read === 0);
  return { total: unreadItems.length, byCategory };
}

function createUnreadService(deps = {}) {
  let http = deps.http || null;
  let auth = deps.auth || null;
  const chatTabIndex = deps.chatTabIndex ?? DEFAULT_CHAT_TAB_INDEX;
  const getWx = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);
  const listeners = new Set();

  let state = {
    chatUnread: 0,
    notificationUnread: 0,
    totalUnread: 0,
    byCategory: {}
  };

  function bind(options = {}) {
    if (options.http) http = options.http;
    if (options.auth) auth = options.auth;
  }

  function getState() {
    return {
      chatUnread: state.chatUnread,
      notificationUnread: state.notificationUnread,
      totalUnread: state.totalUnread,
      byCategory: Object.assign({}, state.byCategory),
      badgeText: formatBadgeText(state.totalUnread)
    };
  }

  function notify() {
    const snapshot = getState();
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch (_) {
        // 忽略单个监听者异常
      }
    }
  }

  function syncTabBarBadge() {
    const api = getWx();
    if (!api) return;
    const text = formatBadgeText(state.totalUnread);
    try {
      if (text && typeof api.setTabBarBadge === 'function') {
        api.setTabBarBadge({ index: chatTabIndex, text, fail() {} });
      } else if (!text && typeof api.removeTabBarBadge === 'function') {
        api.removeTabBarBadge({ index: chatTabIndex, fail() {} });
      }
    } catch (_) {
      // 非 TabBar 页面调用微信角标 API 可能抛错，静默忽略并在切回 Tab 页时重新同步
    }
  }

  function setCounts({ chatUnread, notificationUnread, byCategory } = {}) {
    const nextChat = chatUnread !== undefined ? toNonNegativeInt(chatUnread) : state.chatUnread;
    const nextNotif = notificationUnread !== undefined ? toNonNegativeInt(notificationUnread) : state.notificationUnread;
    state = {
      chatUnread: nextChat,
      notificationUnread: nextNotif,
      totalUnread: nextChat + nextNotif,
      byCategory: byCategory ? Object.assign({}, byCategory) : state.byCategory
    };
    syncTabBarBadge();
    notify();
    return getState();
  }

  function reset() {
    return setCounts({ chatUnread: 0, notificationUnread: 0, byCategory: {} });
  }

  function applyWsEvent(frame) {
    if (!frame || typeof frame !== 'object') return getState();
    const type = String(frame.type || '').toUpperCase();
    if (type === 'UNREAD_COUNT' || type === 'UNREAD_SYNC') {
      return setCounts({
        chatUnread: frame.chatUnread ?? frame.chat_unread,
        notificationUnread: frame.notificationUnread ?? frame.notification_unread,
        byCategory: frame.byCategory
      });
    }
    if (type === 'CHAT_MESSAGE' || type === 'MESSAGE') {
      const currentUser = auth && typeof auth.getUser === 'function' ? auth.getUser() : null;
      const senderId = String(frame.senderId ?? frame.sender_id ?? (frame.data && frame.data.senderId) ?? '');
      if (currentUser && currentUser.id && senderId && senderId === currentUser.id) {
        return getState();
      }
      return setCounts({ chatUnread: state.chatUnread + 1 });
    }
    if (type === 'NOTIFICATION') {
      return setCounts({ notificationUnread: state.notificationUnread + 1 });
    }
    return getState();
  }

  async function refresh() {
    if (!http || !auth || !auth.isAuthenticated()) {
      return reset();
    }
    const [convRes, notifRes] = await Promise.all([
      http.request({ path: '/chats/conversations', method: 'GET', authRequired: true })
        .then((data) => ({ ok: true, data }))
        .catch(() => ({ ok: false, data: null })),
      http.request({ path: '/notifications', method: 'GET', data: { page: 1, pageSize: 1 }, authRequired: true })
        .then((data) => ({ ok: true, data }))
        .catch(() => ({ ok: false, data: null }))
    ]);

    const nextChat = convRes.ok ? sumConversationUnread(convRes.data) : state.chatUnread;
    const notifStats = notifRes.ok
      ? extractNotificationUnread(notifRes.data)
      : { total: state.notificationUnread, byCategory: state.byCategory };

    return setCounts({
      chatUnread: nextChat,
      notificationUnread: notifStats.total,
      byCategory: notifStats.byCategory
    });
  }

  async function markAllNotificationsRead(category) {
    if (!http || !auth || !auth.isAuthenticated()) return getState();
    const payload = category ? { category } : {};
    await http.request({
      path: '/notifications/read-all',
      method: 'PUT',
      data: payload,
      authRequired: true
    });
    if (!category) {
      return setCounts({ notificationUnread: 0, byCategory: {} });
    }
    return refresh();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    bind,
    getState,
    setCounts,
    reset,
    refresh,
    applyWsEvent,
    markAllNotificationsRead,
    syncTabBarBadge,
    subscribe
  };
}

const defaultUnread = createUnreadService();

module.exports = Object.assign(
  { createUnreadService, formatBadgeText, sumConversationUnread, extractNotificationUnread },
  defaultUnread
);
