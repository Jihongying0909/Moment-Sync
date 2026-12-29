// 全局未读计数与「消息」TabBar 角标同步服务（对齐后端 PR #14 聊天与通知协议）。
// - HTTP 通知未读数：GET /api/notifications/unread-count -> data.count
// - HTTP 聊天未读数：分页汇总 GET /api/chats/conversations?page=...&pageSize=50 的 unreadCount
// - HTTP 通知全部已读：PUT /api/notifications/read-all（无请求体）-> data.{ updatedCount, unreadCount }
// - WS 权威未读推送：CHAT_UNREAD_COUNT / NOTIFICATION_UNREAD_COUNT -> frame.data.count
//   （按后端约定，不基于 MESSAGE 帧在客户端本地累加估值，避免与权威推送交错产生重复计数）

const DEFAULT_CHAT_TAB_INDEX = 2;
const CONVERSATION_PAGE_SIZE = 50;
const MAX_CONVERSATION_PAGES = 20;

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
  if (typeof payload === 'number') {
    return { total: toNonNegativeInt(payload), byCategory: {} };
  }
  if (!payload || typeof payload !== 'object') {
    return { total: 0, byCategory: {} };
  }
  const direct = payload.count
    ?? payload.unreadCount
    ?? payload.unread_count
    ?? payload.unreadTotal
    ?? payload.totalUnread;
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
  const unreadItems = items.filter((item) => item && (item.isRead === false || item.is_read === 0));
  return { total: unreadItems.length, byCategory };
}

function extractFrameCount(frame) {
  if (!frame || typeof frame !== 'object') return undefined;
  const data = frame.data && typeof frame.data === 'object' ? frame.data : null;
  if (data && data.count !== undefined) return toNonNegativeInt(data.count);
  if (data && data.unreadCount !== undefined) return toNonNegativeInt(data.unreadCount);
  if (frame.count !== undefined) return toNonNegativeInt(frame.count);
  return undefined;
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
    if (notificationUnread !== undefined) notificationVersion++;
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

  let readEpoch = 0, refreshVersion = 0, notificationVersion = 0;
  const pendingReads = new Map();
  function reset() {
    readEpoch++;
    refreshVersion++;
    pendingReads.clear();
    return setCounts({ chatUnread: 0, notificationUnread: 0, byCategory: {} });
  }

  function applyWsEvent(frame) {
    if (!frame || typeof frame !== 'object') return getState();
    const type = String(frame.type || '').toUpperCase();

    // 后端权威聊天未读总数推送：{"type":"CHAT_UNREAD_COUNT","code":0,"data":{"count":2}}
    if (type === 'CHAT_UNREAD_COUNT') {
      const count = extractFrameCount(frame);
      if (count !== undefined) {
        return setCounts({ chatUnread: count });
      }
      return getState();
    }

    // 后端权威通知未读总数推送：{"type":"NOTIFICATION_UNREAD_COUNT","code":0,"data":{"count":1}}
    if (type === 'NOTIFICATION_UNREAD_COUNT') {
      const count = extractFrameCount(frame);
      if (count !== undefined) {
        return setCounts({ notificationUnread: count });
      }
      return getState();
    }

    // 兼容聚合未读推送信封
    if (type === 'UNREAD_COUNT' || type === 'UNREAD_SYNC') {
      const src = frame.data && typeof frame.data === 'object' ? frame.data : frame;
      return setCounts({
        chatUnread: src.chatUnread ?? src.chat_unread,
        notificationUnread: src.notificationUnread ?? src.notification_unread,
        byCategory: src.byCategory
      });
    }

    // MESSAGE / READ_OK / CONVERSATIONS_CHANGED 后由后端紧随推送精确计数，不在前端做本地 +1 估算。
    return getState();
  }

  async function fetchAllChatUnread() {
    let totalUnread = 0;
    let page = 1;
    let seenCount = 0;

    while (page <= MAX_CONVERSATION_PAGES) {
      const res = await http.request({
        path: '/chats/conversations',
        method: 'GET',
        data: { page, pageSize: CONVERSATION_PAGE_SIZE },
        authRequired: true
      });
      totalUnread += sumConversationUnread(res);

      const items = Array.isArray(res)
        ? res
        : (res && Array.isArray(res.items) ? res.items : (res && Array.isArray(res.list) ? res.list : []));
      seenCount += items.length;
      const total = res && typeof res.total === 'number' ? res.total : seenCount;
      if (items.length === 0 || seenCount >= total || items.length < CONVERSATION_PAGE_SIZE) {
        break;
      }
      page += 1;
    }
    return totalUnread;
  }

  async function fetchNotificationUnread() {
    const res = await http.request({
      path: '/notifications/unread-count',
      method: 'GET',
      authRequired: true
    });
    return extractNotificationUnread(res);
  }

  async function refresh() {
    if (!http || !auth || !auth.isAuthenticated()) {
      return reset();
    }
    const version = ++refreshVersion;
    const before = notificationVersion;
    const [convRes, notifRes] = await Promise.all([
      fetchAllChatUnread()
        .then((count) => ({ ok: true, count }))
        .catch(() => ({ ok: false, count: state.chatUnread })),
      fetchNotificationUnread()
        .then((stats) => ({ ok: true, stats }))
        .catch(() => ({ ok: false, stats: { total: state.notificationUnread, byCategory: state.byCategory } }))
    ]);

    if (version !== refreshVersion) return getState();
    if (before !== notificationVersion) return setCounts({chatUnread:convRes.ok ? convRes.count : state.chatUnread});
    return setCounts({
      chatUnread: convRes.ok ? convRes.count : state.chatUnread,
      notificationUnread: notifRes.ok ? notifRes.stats.total : state.notificationUnread,
      byCategory: notifRes.ok ? notifRes.stats.byCategory : state.byCategory
    });
  }

  // 同一条通知只发送一次在途请求。
  function markNotificationRead(id) {
    const key = String(id);
    if (!http || !auth || !auth.isAuthenticated() || !/^[1-9]\d*$/.test(key)) return Promise.reject(Error('通知不可用'));
    if (pendingReads.has(key)) return pendingReads.get(key);
    const epoch = readEpoch;
    const task = http.request({path:'/notifications/'+key+'/read',method:'PUT',authRequired:true})
      .then(res => {
        if (epoch === readEpoch && res && res.unreadCount !== undefined) {
          setCounts({notificationUnread:toNonNegativeInt(res.unreadCount)});
        }
        return res;
      }).finally(()=>{if (pendingReads.get(key)===task) pendingReads.delete(key);});
    pendingReads.set(key,task);
    return task;
  }

  async function markAllNotificationsRead() {
    const epoch = readEpoch;
    if (!http || !auth || !auth.isAuthenticated()) return getState();
    const res = await http.request({
      path: '/notifications/read-all',
      method: 'PUT',
      authRequired: true
    });
    if (epoch !== readEpoch) return getState();
    const nextUnread = res && typeof res === 'object' && res.unreadCount !== undefined
      ? toNonNegativeInt(res.unreadCount)
      : 0;
    return setCounts({ notificationUnread: nextUnread, byCategory: {} });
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
    markNotificationRead,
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
