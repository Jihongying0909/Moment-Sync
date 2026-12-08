const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { resolveEnv, deriveWsUrl, normalizeWsUrl } = require('../config/env');
const { createWsClient } = require('../services/ws');
const { createUnreadService, formatBadgeText } = require('../services/unread');
const { createRouter, ROUTES, isTabPath } = require('../services/router');
const { bootstrapHost } = require('../app');

const memoryModel = require('../modules/memory/services/memory-model');
const memoryClient = require('../modules/memory/services/client');
const agentModel = require('../modules/agent/services/agent-model');
const agentClient = require('../modules/agent/services/client');

function createStorageMock(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k)
  };
}

function loadComponentDefinition(relPath) {
  let captured = null;
  const prevComponent = global.Component;
  global.Component = (def) => { captured = def; };
  try {
    const resolved = require.resolve(relPath);
    delete require.cache[resolved];
    require(resolved);
  } finally {
    global.Component = prevComponent;
  }
  return captured;
}

function mountComponent(def, props = {}) {
  const events = [];
  const data = {};
  for (const [key, spec] of Object.entries(def.properties || {})) {
    data[key] = Object.prototype.hasOwnProperty.call(props, key) ? props[key] : spec.value;
  }
  Object.assign(data, JSON.parse(JSON.stringify(def.data || {})));

  const instance = {
    data,
    events,
    setData(patch) { Object.assign(this.data, patch); },
    triggerEvent(name, detail) { this.events.push({ name, detail }); }
  };
  for (const [name, fn] of Object.entries(def.methods || {})) {
    instance[name] = fn.bind(instance);
  }
  return instance;
}

test('env derives ws:// and wss:// chat endpoints and honors valid storage overrides', () => {
  assert.equal(deriveWsUrl('http://localhost:8080/api'), 'ws://localhost:8080/ws/chat');
  assert.equal(deriveWsUrl('https://campus.szu.edu/app/api/'), 'wss://campus.szu.edu/app/ws/chat');
  assert.equal(normalizeWsUrl('http://not-ws/ws/chat'), '');

  const envDefault = resolveEnv({ baseUrl: 'https://demo.momentsync.edu/api' });
  assert.equal(envDefault.wsBaseUrl, 'wss://demo.momentsync.edu/ws/chat');

  const envOverride = resolveEnv({
    storage: createStorageMock({
      moment_sync_api_base_url: 'http://192.168.1.9:8080/api',
      moment_sync_ws_base_url: 'ws://192.168.1.9:9090/ws/chat/'
    })
  });
  assert.equal(envOverride.apiBaseUrl, 'http://192.168.1.9:8080/api');
  assert.equal(envOverride.wsBaseUrl, 'ws://192.168.1.9:9090/ws/chat');
});

test('ws client uses first-frame AUTH, waits for AUTH_OK before sending/heartbeat, handles errors and polling fallback', () => {
  const sockets = [];
  const timeouts = [];
  const intervals = [];
  let pollHits = 0;
  let authFailures = [];
  let authEvents = [];

  const wxMock = {
    connectSocket(opts) {
      const listeners = {};
      const sent = [];
      const task = {
        url: opts.url,
        header: opts.header,
        sent,
        closed: false,
        onOpen(fn) { listeners.open = fn; },
        onMessage(fn) { listeners.message = fn; },
        onError(fn) { listeners.error = fn; },
        onClose(fn) { listeners.close = fn; },
        send({ data }) { sent.push(JSON.parse(data)); },
        close() { task.closed = true; },
        _emit(name, payload) { if (listeners[name]) listeners[name](payload); }
      };
      sockets.push(task);
      return task;
    }
  };

  const received = [];
  const ws = createWsClient({
    wsBaseUrl: 'ws://localhost:8080/ws/chat?stale=1',
    auth: { getToken: () => 'jwt-abc' },
    wx: wxMock,
    maxReconnectAttempts: 2,
    baseReconnectMs: 1000,
    onPoll: () => { pollHits += 1; },
    onAuthFailure: (frame) => { authFailures.push(frame); },
    onAuthenticated: (frame, meta) => { authEvents.push({ frame, meta }); },
    setTimeout(fn, delay) { const id = timeouts.length; timeouts.push({ fn, delay, cleared: false }); return id; },
    clearTimeout(id) { if (timeouts[id]) timeouts[id].cleared = true; },
    setInterval(fn, delay) { const id = intervals.length; intervals.push({ fn, delay, cleared: false }); return id; },
    clearInterval(id) { if (intervals[id]) intervals[id].cleared = true; }
  });

  ws.onMessage((msg) => received.push(msg));

  assert.equal(ws.connect(), true);
  assert.equal(sockets.length, 1);
  // 握手 URL 必须是纯路径，不在 URL 或握手 Header 中携带 JWT
  assert.equal(sockets[0].url, 'ws://localhost:8080/ws/chat');
  assert.equal(sockets[0].header, undefined);

  // 打开连接 -> 进入 authenticating，发送首帧 AUTH；在收到 AUTH_OK 前禁止发送业务帧
  sockets[0]._emit('open');
  assert.equal(ws.getStatus().state, 'authenticating');
  assert.equal(ws.getStatus().connected, false);
  assert.equal(sockets[0].sent[0].type, 'AUTH');
  assert.equal(sockets[0].sent[0].token, 'jwt-abc');
  assert.ok(sockets[0].sent[0].requestId);
  assert.equal(ws.send({ type: 'PING' }), false);

  // 收到 AUTH_OK -> 真正进入 connected 并开启 PING 心跳
  sockets[0]._emit('message', {
    data: JSON.stringify({
      type: 'AUTH_OK',
      requestId: sockets[0].sent[0].requestId,
      code: 0,
      message: '成功',
      data: { userId: '7', expiresAt: '2026-11-30T10:00:00Z' }
    })
  });
  assert.equal(ws.getStatus().connected, true);
  assert.equal(ws.getStatus().authenticated, true);
  assert.equal(authEvents.length, 1);
  assert.equal(authEvents[0].meta.isReconnect, false);

  // 心跳发送标准 PING 帧（仅 type + requestId）
  intervals[0].fn();
  assert.equal(sockets[0].sent[1].type, 'PING');
  assert.ok(sockets[0].sent[1].requestId);

  // 业务命令封装：SEND / READ
  const sendReqId = ws.sendChatMessage({ conversationId: '42', messageType: 'TEXT', content: '你好' });
  assert.ok(sendReqId);
  assert.deepEqual(sockets[0].sent[2], {
    type: 'SEND',
    requestId: sendReqId,
    conversationId: '42',
    messageType: 'TEXT',
    content: '你好'
  });

  // 忽略 PONG，透传权威推送帧与业务消息
  sockets[0]._emit('message', { data: JSON.stringify({ type: 'PONG', code: 0 }) });
  sockets[0]._emit('message', { data: JSON.stringify({ type: 'CHAT_UNREAD_COUNT', code: 0, data: { count: 2 } }) });
  assert.equal(received[received.length - 1].type, 'CHAT_UNREAD_COUNT');

  // 第 1 次断线 -> 退避 1000ms 重连
  sockets[0]._emit('close');
  assert.equal(ws.getStatus().state, 'reconnecting');
  const firstReconnectTimer = timeouts[timeouts.length - 1];
  assert.equal(firstReconnectTimer.delay, 1000);
  firstReconnectTimer.fn();
  assert.equal(sockets.length, 2);

  // 第 2 次断线 -> 退避 2000ms 重连
  sockets[1]._emit('error');
  const secondReconnectTimer = timeouts[timeouts.length - 1];
  assert.equal(secondReconnectTimer.delay, 2000);
  secondReconnectTimer.fn();
  assert.equal(sockets.length, 3);

  // 超过最大重连次数 -> 自动降级 HTTP 轮询
  sockets[2]._emit('close');
  assert.equal(ws.getStatus().state, 'polling');
  assert.equal(ws.getStatus().usingPolling, true);
  assert.equal(pollHits, 1);

  // 重新连接并收到 40101 / 40302 -> 立即停止重连并回调 onAuthFailure
  ws.connect();
  assert.equal(sockets.length, 4);
  sockets[3]._emit('open');
  sockets[3]._emit('message', {
    data: JSON.stringify({ type: 'ERROR', code: 40302, message: '当前账号已被禁用' })
  });
  assert.equal(ws.getStatus().state, 'closed');
  assert.equal(authFailures.length, 1);
  assert.equal(authFailures[0].code, 40302);

  // 同账号连接数超限 42901 -> 降级为 HTTP 轮询，不盲目重连
  ws.connect();
  assert.equal(sockets.length, 5);
  sockets[4]._emit('open');
  sockets[4]._emit('message', {
    data: JSON.stringify({ type: 'ERROR', code: 42901, message: '连接数量已达上限' })
  });
  assert.equal(ws.getStatus().state, 'polling');
});

test('unread service aligns with PR #14 unread-count, paginated conversations, bodyless read-all and WS count pushes', async () => {
  assert.equal(formatBadgeText(0), '');
  assert.equal(formatBadgeText(9), '9');
  assert.equal(formatBadgeText(128), '99+');

  const badgeCalls = [];
  const httpCalls = [];
  const wxMock = {
    setTabBarBadge(opts) { badgeCalls.push({ op: 'set', index: opts.index, text: opts.text }); },
    removeTabBarBadge(opts) { badgeCalls.push({ op: 'remove', index: opts.index }); }
  };

  let authed = true;
  const unread = createUnreadService({
    wx: wxMock,
    auth: {
      isAuthenticated: () => authed,
      getUser: () => ({ id: '100' })
    },
    http: {
      request(opts) {
        httpCalls.push(opts);
        if (opts.path === '/chats/conversations') {
          if (opts.data.page === 1) {
            // 模拟分页总数 51 条：第 1 页返回 50 条（首条未读 2），触发翻第 2 页
            const page1 = [{ id: '1', unreadCount: 2 }];
            for (let i = 2; i <= 50; i += 1) page1.push({ id: String(i), unreadCount: 0 });
            return Promise.resolve({ items: page1, total: 51, page: 1, pageSize: 50 });
          }
          return Promise.resolve({ items: [{ id: '51', unreadCount: 3 }], total: 51, page: 2, pageSize: 50 });
        }
        if (opts.path === '/notifications/unread-count') {
          return Promise.resolve({ count: 98 });
        }
        if (opts.path === '/notifications/read-all' && opts.method === 'PUT') {
          // 确认严格不传请求体，并模拟并发新到 1 条未读通知（unreadCount: 1）
          assert.equal(opts.data, undefined);
          return Promise.resolve({ updatedCount: 98, unreadCount: 1 });
        }
        return Promise.reject(new Error('unexpected: ' + opts.path));
      }
    }
  });

  const snap = await unread.refresh();
  assert.equal(snap.chatUnread, 5);
  assert.equal(snap.notificationUnread, 98);
  assert.equal(snap.totalUnread, 103);
  assert.equal(snap.badgeText, '99+');
  assert.deepEqual(badgeCalls[badgeCalls.length - 1], { op: 'set', index: 2, text: '99+' });
  assert.ok(httpCalls.some((c) => c.path === '/notifications/unread-count'));

  // 收到 MESSAGE / READ_OK 不在本地瞎累加或覆盖总数，只信任权威未读推送帧
  unread.applyWsEvent({ type: 'MESSAGE', code: 0, data: { id: '900', senderId: '200' } });
  unread.applyWsEvent({ type: 'READ_OK', code: 0, data: { lastReadMessageId: '900', unreadCount: 0 } });
  assert.equal(unread.getState().chatUnread, 5);

  // 收到后端权威推送 CHAT_UNREAD_COUNT 与 NOTIFICATION_UNREAD_COUNT -> 精确更新并同步角标
  unread.applyWsEvent({ type: 'CHAT_UNREAD_COUNT', code: 0, message: '成功', data: { count: 4 } });
  unread.applyWsEvent({ type: 'NOTIFICATION_UNREAD_COUNT', code: 0, message: '成功', data: { count: 2 } });
  assert.equal(unread.getState().chatUnread, 4);
  assert.equal(unread.getState().notificationUnread, 2);
  assert.equal(unread.getState().totalUnread, 6);
  assert.deepEqual(badgeCalls[badgeCalls.length - 1], { op: 'set', index: 2, text: '6' });

  // 一键已读：无请求体，并使用后端返回的 unreadCount（保留并发新到达的 1 条未读）
  await unread.markAllNotificationsRead();
  assert.equal(unread.getState().notificationUnread, 1);
  assert.equal(unread.getState().totalUnread, 5);
  assert.deepEqual(badgeCalls[badgeCalls.length - 1], { op: 'set', index: 2, text: '5' });

  // 退出清空角标
  authed = false;
  unread.reset();
  assert.equal(unread.getState().totalUnread, 0);
  assert.deepEqual(badgeCalls[badgeCalls.length - 1], { op: 'remove', index: 2 });
});

test('memory-model strictly strips hidden content/media for locked time capsules and reveals unlocked ones', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');

  // 即使后端误带了正文和图片，到期前的胶囊前端仍必须强制清空
  const locked = memoryModel.normalizeCapsule({
    id: '9007199254740995',
    title: '写给明年毕业季的自己',
    content: '这是绝不能提前泄露的正文',
    imageUrl: 'https://img.test/secret.jpg',
    mood: '期待',
    campusLocation: '演会中心',
    capsuleUnlockAt: '2027-06-01T00:00:00Z',
    visibility: 'PRIVATE'
  }, now);

  assert.equal(locked.id, '9007199254740995');
  assert.equal(locked.locked, true);
  assert.equal(locked.title, '写给明年毕业季的自己');
  assert.equal(locked.content, '');
  assert.equal(locked.excerpt, '');
  assert.equal(locked.imageUrl, '');
  assert.equal(locked.mood, '');
  assert.equal(locked.campusLocation, '');
  assert.match(locked.countdownLabel, /还剩 \d+ 天/);

  // 到期后的胶囊正常展示正文与配图
  const unlocked = memoryModel.normalizeCapsule({
    id: '9007199254740996',
    title: '去年的期中复盘',
    content: '原来当时焦虑的事情后来都顺利通过了',
    imageUrl: 'https://img.test/open.jpg',
    campusLocation: '图书馆',
    capsuleUnlockAt: '2026-11-01T00:00:00Z'
  }, now);

  assert.equal(unlocked.locked, false);
  assert.equal(unlocked.countdownLabel, '已开启');
  assert.equal(unlocked.content, '原来当时焦虑的事情后来都顺利通过了');
  assert.equal(unlocked.imageUrl, 'https://img.test/open.jpg');
});

test('memory-model normalizes 4D timeline, stories with collaborators and annual report with BIGINT strings', () => {
  const tl = memoryModel.normalizeTimeline({
    items: [
      {
        id: '9007199254740993',
        title: '深秋晚霞',
        content: '南区操场天空很粉',
        mood: '开心',
        campus_location: '运动场',
        event_date: '2026-11-20'
      },
      {
        id: '9007199254740994',
        title: '晚自习整理需求',
        content: '写了接口文档',
        mood: '平静',
        campus_location: '图书馆',
        created_at: '2026-10-12 20:00:00'
      }
    ],
    onThisDay: [{ id: '88', title: '去年今日打卡', eventDate: '2025-11-29' }]
  });

  assert.equal(tl.totalCount, 2);
  assert.equal(tl.groups.length, 2);
  assert.equal(tl.groups[0].key, '2026-11');
  assert.equal(tl.groups[0].items[0].id, '9007199254740993');
  assert.equal(tl.onThisDay.length, 1);
  assert.equal(tl.moodStats.length, 2);
  assert.equal(tl.footprints.length, 2);

  // 故事集校验与好友协作者归一化
  assert.throws(() => memoryModel.validateStoryDraft({ title: '  ' }), /故事集标题需为/);
  const story = memoryModel.normalizeStory({
    id: '9007199254741001',
    owner_id: '2',
    title: '荔园的秋与冬',
    visibility: 'CONNECTIONS',
    collaborators: [{ user_id: '9007199254741002', nickname: '小频', role: 'EDITOR' }],
    posts: [
      { id: '9007199254740994', title: '第二篇', sort_order: 2 },
      { id: '9007199254740993', title: '第一篇', sort_order: 1 }
    ]
  }, '2');
  assert.equal(story.id, '9007199254741001');
  assert.equal(story.isOwner, true);
  assert.equal(story.canEdit, true);
  assert.equal(story.collaborators[0].userId, '9007199254741002');
  assert.equal(story.posts[0].title, '第一篇');

  // 年度拾光报告归一化
  const report = memoryModel.normalizeAnnualReport({
    year: '2026',
    postCount: 28,
    imageCount: 64,
    videoCount: 3,
    mostActiveMonth: '2026-11',
    topTags: [{ id: '2', name: '摄影', count: 11 }],
    topLocations: [{ location: '图书馆', count: 14 }],
    interactionsReceived: { reactions: 40, comments: 18, favorites: 12, ratings: 9 },
    highlightPost: { id: '9007199254740993', title: '深秋晚霞' },
    similarBuddy: { userId: '9007199254741002', nickname: '小频', similarityPercent: 86 }
  });
  assert.equal(report.isEmpty, false);
  assert.equal(report.interactions.total, 79);
  assert.equal(report.highlightPost.id, '9007199254740993');
  assert.equal(report.similarBuddy.similarityPercent, 86);
});

test('agent client and polish-modal enforce explicit user confirmation before writing or mutating drafts', async () => {
  const calls = [];
  agentClient.configure({
    request({ path: p, method, data }) {
      calls.push({ path: p, method, data });
      if (p === '/agent/polish') {
        return Promise.resolve({
          polishedTitle: '傍晚操场的橘色晚霞',
          polishedContent: '跑完两圈抬头刚好看见操场边的橘色云层，晚风很舒服。',
          recommendedTags: [{ id: '2', name: '摄影' }],
          recommendedMood: '开心',
          recommendedCircle: { id: '3', name: '校园光影社' },
          moderationHint: ''
        });
      }
      if (p === '/agent/chat') {
        return Promise.resolve({
          reply: '已帮你挑出本月 2 条摄影印记，整理了一份故事集草稿。',
          intent: 'STORY_DRAFT',
          posts: [{ id: '9007199254740993', title: '晚霞' }],
          similarUsers: [{ userId: '9007199254741002', nickname: '小频', similarityPercent: 82 }],
          storyDraft: {
            title: '十一月校园光影',
            description: '本月摄影印记合集',
            postIds: ['9007199254740993', '9007199254740994']
          }
        });
      }
      if (p === '/stories' && method === 'POST') {
        return Promise.resolve({ id: '9007199254742000', title: data.title });
      }
      if (p === '/users/9007199254741002/follow' && method === 'POST') {
        return Promise.resolve({ followed: true });
      }
      return Promise.reject(new Error(`unexpected call: ${method} ${p}`));
    }
  });

  // 1. 测试 polish-modal：仅请求 /agent/polish，不写库；取消时不触发 apply；仅点击采用时触发 apply
  const modalDef = loadComponentDefinition('../modules/agent/components/polish-modal/index.js');
  const modal = mountComponent(modalDef, {
    visible: true,
    title: '晚霞',
    content: '操场边看到晚霞了'
  });
  await modal.requestPolish();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/agent/polish');
  assert.equal(modal.events.length, 0);

  modal.onClose();
  assert.equal(modal.events[0].name, 'close');

  modal.onApply();
  assert.equal(modal.events[1].name, 'apply');
  assert.equal(modal.events[1].detail.polishedTitle, '傍晚操场的橘色晚霞');

  // 2. 测试 agent chat：只读返回草稿（status=draft），不自动创建故事集也不自动关注
  const chatRes = await agentClient.chat('帮我整理本月摄影印记成故事集');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].path, '/agent/chat');
  assert.equal(chatRes.storyDraft.status, 'draft');
  assert.deepEqual(chatRes.storyDraft.postIds, ['9007199254740993', '9007199254740994']);
  assert.equal(chatRes.similarUsers[0].followed, false);

  // 3. 只有显式确认后才调用真实业务写接口
  const created = await agentClient.confirmCreateStory(chatRes.storyDraft);
  assert.equal(calls[2].path, '/stories');
  assert.equal(calls[2].method, 'POST');
  assert.deepEqual(calls[2].data.postIds, ['9007199254740993', '9007199254740994']);
  assert.equal(created.id, '9007199254742000');

  await agentClient.confirmFollowUser('9007199254741002');
  assert.equal(calls[3].path, '/users/9007199254741002/follow');
  assert.equal(calls[3].method, 'POST');
});

test('bootstrapHost wires V2 services and clears ws + unread state on logout', async () => {
  const navigated = [];
  const badgeOps = [];
  const services = bootstrapHost({
    baseUrl: 'http://localhost:8080/api',
    storage: createStorageMock(),
    wx: {
      navigateTo({ url, success }) { navigated.push(url); if (success) success(); },
      switchTab({ url, success }) { navigated.push(url); if (success) success(); },
      setTabBarBadge(opts) { badgeOps.push(opts); },
      removeTabBarBadge(opts) { badgeOps.push({ remove: opts.index }); },
      request(opts) {
        if (opts.url.endsWith('/stories/9007199254741001/collaborators') && opts.method === 'POST') {
          assert.equal(opts.data.userId, '9007199254741002');
          opts.success({ statusCode: 200, data: { code: 0, data: { ok: true } } });
          return;
        }
        opts.fail(new Error('unexpected url: ' + opts.url));
      }
    }
  });

  services.auth.setSession({ token: 'v2-jwt', user: { id: '2', nickname: '小光' } });
  services.unread.setCounts({ chatUnread: 2, notificationUnread: 3 });
  assert.equal(services.unread.getState().totalUnread, 5);

  await memoryClient.addCollaborator('9007199254741001', '9007199254741002');
  await services.router.openStoryDetail('9007199254741001');
  assert.equal(navigated[0], '/modules/memory/pages/story-detail/index?id=9007199254741001');

  assert.equal(isTabPath(ROUTES.SOCIAL), true);
  assert.equal(isTabPath(ROUTES.CHAT), true);
  assert.equal(isTabPath(ROUTES.TIMELINE), false);

  services.auth.logout();
  assert.equal(services.unread.getState().totalUnread, 0);
  assert.equal(services.ws.getStatus().state, 'closed');
  assert.deepEqual(badgeOps[badgeOps.length - 1], { remove: 2 });
});

test('bootstrapHost wires PR #14 WS unread pushes, reconnect refresh, and 40302/40101 auth logout', async () => {
  const badgeOps = [];
  const navCalls = [];
  const httpCalls = [];
  const sockets = [];

  const wxMock = {
    navigateTo({ url, success }) { navCalls.push(url); if (success) success(); },
    setTabBarBadge(opts) { badgeOps.push({ op: 'set', text: opts.text }); },
    removeTabBarBadge() { badgeOps.push({ op: 'remove' }); },
    connectSocket(opts) {
      const listeners = {};
      const sent = [];
      const task = {
        url: opts.url,
        sent,
        onOpen(fn) { listeners.open = fn; },
        onMessage(fn) { listeners.message = fn; },
        onError(fn) { listeners.error = fn; },
        onClose(fn) { listeners.close = fn; },
        send({ data }) { sent.push(JSON.parse(data)); },
        close() {},
        _emit(name, payload) { if (listeners[name]) listeners[name](payload); }
      };
      sockets.push(task);
      return task;
    },
    request(opts) {
      httpCalls.push(opts);
      if (opts.url.endsWith('/notifications/read-all') && opts.method === 'PUT') {
        assert.equal(Object.prototype.hasOwnProperty.call(opts, 'data'), false);
        opts.success({ statusCode: 200, data: { code: 0, data: { updatedCount: 2, unreadCount: 0 } } });
        return;
      }
      if (opts.url.endsWith('/notifications/unread-count')) {
        opts.success({ statusCode: 200, data: { code: 0, data: { count: 1 } } });
        return;
      }
      if (opts.url.endsWith('/chats/conversations')) {
        opts.success({ statusCode: 200, data: { code: 0, data: { items: [{ id: '8', unreadCount: 3 }], total: 1 } } });
        return;
      }
      if (opts.url.endsWith('/users/me')) {
        opts.success({ statusCode: 403, data: { code: 40302, message: '当前账号已被禁用', data: null } });
        return;
      }
      opts.fail(new Error('unexpected: ' + opts.url));
    }
  };

  const services = bootstrapHost({
    baseUrl: 'http://localhost:8080/api',
    storage: createStorageMock(),
    wx: wxMock,
    getCurrentPages: () => [{ route: 'modules/chat/pages/inbox/index', options: {} }]
  });
  services.auth.setSession({ token: 'live-jwt', user: { id: '7', nickname: '小光' } });

  // 1. 建立 WS，首帧 AUTH -> 收到 AUTH_OK + CHAT_UNREAD_COUNT + NOTIFICATION_UNREAD_COUNT
  services.ws.connect();
  assert.equal(sockets[0].url, 'ws://localhost:8080/ws/chat');
  sockets[0]._emit('open');
  sockets[0]._emit('message', { data: JSON.stringify({ type: 'AUTH_OK', code: 0, data: { userId: '7' } }) });
  sockets[0]._emit('message', { data: JSON.stringify({ type: 'CHAT_UNREAD_COUNT', code: 0, data: { count: 3 } }) });
  sockets[0]._emit('message', { data: JSON.stringify({ type: 'NOTIFICATION_UNREAD_COUNT', code: 0, data: { count: 2 } }) });

  assert.equal(services.unread.getState().chatUnread, 3);
  assert.equal(services.unread.getState().notificationUnread, 2);
  assert.equal(services.unread.getState().totalUnread, 5);
  assert.deepEqual(badgeOps[badgeOps.length - 1], { op: 'set', text: '5' });

  // 2. 无请求体 PUT /notifications/read-all
  await services.unread.markAllNotificationsRead();
  assert.equal(services.unread.getState().notificationUnread, 0);
  assert.equal(services.unread.getState().totalUnread, 3);

  // 3. HTTP 403/40302 账号被禁用 -> 清理会话、断开 WS 并跳登录页
  await assert.rejects(() => services.http.request({ path: '/users/me' }), (err) => err.code === 40302);
  assert.equal(services.auth.isAuthenticated(), false);
  assert.equal(services.ws.getStatus().state, 'closed');
  assert.equal(navCalls[navCalls.length - 1], ROUTES.LOGIN);
});

test('V2 app.json configures 4-tab bar without style:v2 and registers all Memory and Agent pages', () => {
  const root = path.resolve(__dirname, '..');
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));

  assert.equal(appJson.style, undefined, 'app.json must NOT set style:v2');
  assert.equal(appJson.tabBar.list.length, 4);
  assert.deepEqual(
    appJson.tabBar.list.map((t) => t.text),
    ['时光', '同频', '消息', '我的']
  );

  const mainPageSet = new Set(appJson.pages);
  const allPageSet = new Set(appJson.pages);
  for (const pkg of appJson.subPackages || appJson.subpackages || []) {
    const cleanRoot = String(pkg.root || '').replace(/^\/+|\/+$/g, '');
    for (const subPage of pkg.pages || []) {
      allPageSet.add(`${cleanRoot}/${String(subPage).replace(/^\/+/, '')}`);
    }
  }

  for (const tab of appJson.tabBar.list) {
    assert.ok(mainPageSet.has(tab.pagePath), `Tab page must stay in main app.json.pages: ${tab.pagePath}`);
    for (const iconKey of ['iconPath', 'selectedIconPath']) {
      assert.ok(tab[iconKey], `Tab "${tab.text}" missing ${iconKey}`);
      const iconFile = path.join(root, tab[iconKey]);
      assert.ok(fs.existsSync(iconFile), `Tab icon missing on disk: ${tab[iconKey]}`);
      assert.ok(fs.statSync(iconFile).size <= 40 * 1024, `Tab icon exceeds 40KB WeChat limit: ${tab[iconKey]}`);
    }
  }

  const expectedWeek2Pages = [
    'modules/social/pages/hub/index',
    'modules/chat/pages/inbox/index',
    'modules/memory/pages/timeline/index',
    'modules/memory/pages/stories/index',
    'modules/memory/pages/story-detail/index',
    'modules/memory/pages/story-editor/index',
    'modules/memory/pages/capsules/index',
    'modules/memory/pages/annual-report/index',
    'modules/agent/pages/chat/index'
  ];
  for (const route of expectedWeek2Pages) {
    assert.ok(allPageSet.has(route), `Missing Week 2 page in app.json pages/subPackages: ${route}`);
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
      assert.ok(fs.existsSync(path.join(root, route + ext)), `Missing file: ${route}${ext}`);
    }
  }
});

test('a slow circle response cannot replace the selected classmates', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../modules/social/pages/hub/index.js'), 'utf8');
  let resolveCircles;
  const social = {
    listCircles: () => new Promise(resolve => { resolveCircles = resolve; }),
    listSimilarUsers: async () => ({ items: [{ userId: '42', nickname: '小光' }] })
  };
  const app = { getServices: () => ({ auth: { isAuthenticated: () => true } }) };
  let page;
  require('node:vm').runInNewContext(source, {
    require: id => id.endsWith('/app') ? app : social,
    Page: definition => { page = definition; }
  });
  page.setData = patch => Object.assign(page.data, patch);
  const old = page.loadActiveTab();
  page.data.activeTab = 'similar';
  await page.loadActiveTab();
  resolveCircles({ items: [{ id: '7', name: '摄影圈' }] });
  await old;
  assert.equal(page.data.items[0].id, '42');
});
