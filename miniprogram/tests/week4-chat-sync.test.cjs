const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const { createWsClient } = require('../services/ws');

const source = readFileSync(join(__dirname, '../modules/chat/pages/room/index.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const message = (id, senderId = '2') => ({ id, senderId, conversationId: '7', messageType: 'TEXT', content: '你好' });

// 运行真实页面和通信层，只替换微信传输、计时器和页面渲染。
async function openRoom({ online = false, history = () => ({ items: [] }), post, read } = {}) {
  const frames = [];
  const requests = [];
  const intervals = new Set();
  const timers = new Set();
  const socket = {
    onOpen(fn) { this.open = fn; },
    onMessage(fn) { this.receive = data => fn({ data: JSON.stringify(data) }); },
    onClose(fn) { this.close = fn; },
    onError() {},
    send({ data }) { frames.push(JSON.parse(data)); }
  };
  let badgePolls = 0;
  const auth = { getToken: () => 'test', getUser: () => ({ id: '4' }) };
  const ws = createWsClient({
    auth, wsBaseUrl: '', wx: { connectSocket: () => socket }, maxReconnectAttempts: 0,
    onPoll: () => { badgePolls++; },
    setInterval: cb => { intervals.add(cb); return cb; },
    clearInterval: cb => intervals.delete(cb),
    setTimeout: () => null
  });
  const http = {
    async request(req) {
      requests.push(req);
      if (req.method === 'POST') return post ? post(req) : message('900', '4');
      if (req.method === 'PUT') return read ? read(req) : {};
      return history(req);
    }
  };
  const connect = () => {
    ws.configure({ wsBaseUrl: 'ws://localhost/ws/chat' });
    ws.connect();
    socket.open();
    socket.receive({ type: 'AUTH_OK' });
  };
  if (online) connect();
  let page;
  runInNewContext(source, {
    require: () => ({ getServices: () => ({ auth, ws, http }) }),
    Page: definition => { page = definition; },
    wx: { showToast() {} },
    setTimeout(fn, delay) { if (delay) timers.add(fn); return fn; },
    clearTimeout: fn => timers.delete(fn)
  });
  page.setData = (patch, done) => { Object.assign(page.data, patch); if (done) done(); };
  await page.onLoad({ id: '7' });
  return {
    page, socket, connect, frames, requests,
    polls: () => badgePolls,
    expire: () => [...timers].forEach(fn => fn()),
    tick: async () => { [...intervals].forEach(fn => fn()); await flush(); },
    retry: () => page.onRetryMessage({ currentTarget: { dataset: { localKey: page.data.messages.at(-1).localKey } } })
  };
}

test('超时重发和改走 HTTP 沿用原消息标识，主动再发相同文字使用新标识', async () => {
  const room = await openRoom({ online: true });
  const { page, frames, socket, requests } = room;
  page.setData({ inputText: '你好' });
  await page.onSend();
  room.expire();
  await room.retry();
  const [first, retry] = frames.filter(frame => frame.type === 'SEND');
  assert.match(first.clientMessageId, /^[a-zA-Z0-9_-]{1,64}$/);
  assert.notEqual(retry.requestId, first.requestId);
  assert.equal(retry.clientMessageId, first.clientMessageId);
  socket.close();
  room.expire();
  await room.retry();
  assert.equal(requests.find(r => r.method === 'POST').data.clientMessageId, first.clientMessageId);
  assert.deepEqual(Array.from(page.data.messages, m => m.id), ['900']);
  room.connect();
  page.setData({ inputText: '你好' });
  await page.onSend();
  assert.notEqual(frames.filter(f => f.type === 'SEND').at(-1).clientMessageId, first.clientMessageId);
});

test('HTTP 发送失败后立即允许重试，切回实时连接仍沿用原标识', async () => {
  const room = await openRoom({ post() { throw new Error('网络中断'); } });
  await room.page.sendPostCard('12');
  assert.equal(room.page.data.messages[0].sendState, 'failed');
  const original = room.requests.find(req => req.method === 'POST').data;
  assert.ok(original.clientMessageId);
  room.connect();
  await room.retry();
  const frame = room.frames.find(f => f.type === 'SEND');
  assert.equal(frame.clientMessageId, original.clientMessageId);
  assert.equal(frame.refPostId, '12');
});

test('轮询刷新当前聊天并通过 HTTP 上报已读，保留全局角标轮询', async () => {
  const items = [];
  const room = await openRoom({ history: () => ({ items }) });
  const initial = room.polls();
  items.unshift(message('9007199254740993'));
  await room.tick();
  await room.tick();
  assert.equal(room.polls(), initial + 2);
  assert.deepEqual(Array.from(room.page.data.messages, m => m.text), ['你好']);
  const reads = room.requests.filter(r => r.method === 'PUT');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].path, '/chats/conversations/7/messages');
  assert.equal(reads[0].data.lastReadMessageId, items[0].id);
});

test('轮询不重叠，页面隐藏时忽略迟到的历史，返回时补拉，卸载后停止', async () => {
  const pending = Promise.withResolvers();
  let calls = 0;
  const room = await openRoom({ history: () => {
    calls++;
    if (calls === 2) return pending.promise;
    return { items: calls === 1 ? [] : [message('3')] };
  } });
  await room.tick();
  await room.tick();
  assert.equal(calls, 2);
  room.page.onHide();
  pending.resolve({ items: [message('2')] });
  await room.tick();
  assert.equal(calls, 2);
  assert.equal(room.page.data.messages.length, 0);
  assert.equal(room.requests.filter(r => r.method === 'PUT').length, 0);
  await room.page.onShow();
  assert.equal(room.page.data.messages[0].id, '3');
  room.page.onUnload();
  await room.tick();
  assert.equal(calls, 3);
});

test('第一条的重复投递不能把随后发出的相同文字标成已送达', async () => {
  const { page, frames, socket } = await openRoom({ online: true });
  for (let i = 0; i < 2; i++) {
    page.setData({ inputText: '你好' });
    await page.onSend();
  }
  const [first, second] = frames.filter(f => f.type === 'SEND');
  socket.receive({ type: 'ACK', requestId: first.requestId, data: message('11', '4') });
  socket.receive({ type: 'MESSAGE', data: message('11', '4') });
  assert.deepEqual(Array.from(page.data.messages, m => m.sendState), ['sent', 'sending']);
  socket.receive({ type: 'ACK', requestId: second.requestId, data: message('12', '4') });
  assert.deepEqual(Array.from(page.data.messages, m => m.id), ['11', '12']);
});

test('空会话轮询补齐多页消息，已读上报失败后下轮重试', async () => {
  let empty = true;
  let attempts = 0;
  const room = await openRoom({
    history({ path }) {
      if (empty) return { items: [] };
      if (path.endsWith('&beforeId=2')) return { items: [message('1')] };
      return { items: [message('3'), message('2')], hasMore: true, nextBeforeId: '2' };
    },
    read() {
      if (++attempts === 1) throw new Error('网络中断');
    }
  });
  empty = false;
  await room.tick();
  assert.deepEqual(Array.from(room.page.data.messages, m => m.id), ['1', '2', '3']);
  await room.tick();
  await room.tick();
  assert.equal(attempts, 2);
});

test('恢复实时连接后忽略旧轮询结果并停止定时拉取', async () => {
  const pending = Promise.withResolvers();
  let calls = 0;
  const room = await openRoom({ history: () => {
    calls++;
    if (calls === 2) return pending.promise;
    return { items: calls === 1 ? [] : [message('4')] };
  } });
  await room.tick();
  room.connect();
  pending.resolve({ items: [message('3')] });
  await room.tick();
  assert.equal(calls, 3);
  assert.deepEqual(Array.from(room.page.data.messages, m => m.id), ['4']);
  assert.equal(room.frames.filter(f => f.type === 'READ').at(-1).lastReadMessageId, '4');
});

test('上翻遇到轮询和恢复连接时，保留新消息并能继续翻到最早一页', async () => {
  const older = Promise.withResolvers();
  const room = await openRoom({
    history({ path }) {
      if (path.endsWith('&beforeId=3')) return older.promise;
      if (path.endsWith('&beforeId=2')) return { items: [message('1')], hasMore: false };
      return { items: [message('3')], hasMore: true, nextBeforeId: '3' };
    }
  });
  const { page } = room;
  const loading = page.onScrollToUpper();
  await room.tick();
  room.connect();
  await flush();
  room.socket.receive({ type: 'MESSAGE', data: message('4') });
  older.resolve({ items: [message('2')], hasMore: true });
  await loading;
  assert.equal(page.data.loadingOlder, false);
  assert.equal(page.data.scrollIntoView, 'msg-3');
  await page.onScrollToUpper();
  assert.deepEqual(Array.from(page.data.messages, m => m.id), ['1', '2', '3', '4']);
  assert.equal(page.data.hasMoreHistory, false);
});

test('切页后能重新上翻，旧响应不能覆盖新请求或提前解除加载状态', async () => {
  const stale = Promise.withResolvers();
  const current = Promise.withResolvers();
  let calls = 0;
  const { page } = await openRoom({
    online: true,
    history({ path }) {
      if (path.endsWith('&beforeId=3')) return ++calls === 1 ? stale.promise : current.promise;
      return { items: [message('3')], hasMore: true, nextBeforeId: '3' };
    }
  });
  const first = page.onScrollToUpper();
  page.onHide();
  await page.onShow();
  assert.equal(page.data.loadingOlder, false);
  const second = page.onScrollToUpper();
  stale.resolve({ items: [message('1')], hasMore: false });
  await first;
  assert.equal(page.data.loadingOlder, true);
  assert.equal(page.data.hasMoreHistory, true);
  await page.onScrollToUpper();
  assert.equal(calls, 2);
  current.resolve({ items: [message('2')], hasMore: true });
  await second;
  assert.equal(page.data.loadingOlder, false);
  assert.deepEqual(Array.from(page.data.messages, m => m.id), ['2', '3']);
});

test('轮询期间上翻失败可重试，不跳过失败的那一页', async () => {
  const older = Promise.withResolvers();
  let attempts = 0;
  const { page, tick } = await openRoom({
    history({ path }) {
      if (!path.endsWith('&beforeId=2')) return { items: [message('2')], hasMore: true, nextBeforeId: '2' };
      return ++attempts === 1 ? older.promise : { items: [message('1')], hasMore: false };
    }
  });
  const loading = page.onScrollToUpper();
  await tick();
  older.reject(new Error('请求超时'));
  await loading;
  assert.equal(page.data.loadingOlder, false);
  await page.onScrollToUpper();
  assert.deepEqual(Array.from(page.data.messages, m => m.id), ['1', '2']);
});
