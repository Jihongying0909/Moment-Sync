const test = require('node:test');
const assert = require('node:assert/strict');
const { createWsClient } = require('../services/ws');

function setup() {
  const timeouts = new Map();
  const intervals = new Map();
  const listeners = new Set();
  const tasks = [];
  let offline = false;
  let attempts = 0;
  let polls = 0;
  const wx = {
    onNetworkStatusChange: fn => listeners.add(fn),
    offNetworkStatusChange: fn => listeners.delete(fn),
    cloud: {
      async connectContainer() {
        attempts++;
        if (offline) throw Error('offline');
        const task = {
          onOpen(fn) { this.open = fn; },
          onMessage(fn) { this.receive = data => fn({ data }); },
          onClose(fn) { this.end = fn; },
          onError() {},
          send() {},
          close() { this.closed = true; }
        };
        tasks.push(task);
        return { socketTask: task };
      }
    }
  };
  const ws = createWsClient({
    wx, container: { env: 'test', service: 'test' }, maxReconnectAttempts: 1,
    auth: { getToken: () => 'unit-test' },
    setTimeout(fn, ms) { timeouts.set(fn, ms); return fn; },
    clearTimeout: fn => timeouts.delete(fn),
    setInterval(fn, ms) { intervals.set(fn, ms); return fn; },
    clearInterval: fn => intervals.delete(fn)
  });
  ws.onPoll(() => { polls++; });
  const fire = async ms => {
    const entry = [...timeouts].find(([, delay]) => delay === ms);
    assert.ok(entry, 'missing timeout ' + ms);
    timeouts.delete(entry[0]);
    entry[0]();
    await Promise.resolve();
  };
  async function fallback() {
    ws.connect();
    await Promise.resolve();
    tasks[0].open();
    tasks[0].receive({ type: 'AUTH_OK' });
    offline = true;
    tasks[0].end();
    await fire(1000);
    assert.equal(ws.getStatus().state, 'polling');
    assert.equal(attempts, 2);
    offline = false;
  }
  return {
    ws, tasks, wx, fallback, fire, timeouts, intervals, listeners,
    attempts: () => attempts, polls: () => polls,
    network(isConnected) { for (const fn of [...listeners]) fn({ isConnected }); }
  };
}

test('恢复网络只发起一次云连接，直到 AUTH_OK 才停止轮询', async () => {
  const r = setup();
  await r.fallback();
  r.network(false);
  assert.equal(r.attempts(), 2);
  r.network(true);
  r.network(true);
  assert.equal(r.attempts(), 3);
  await Promise.resolve();
  const task = r.tasks.at(-1);
  task.open();
  r.ws.connect(); // 消息页同时进入前台
  assert.equal(r.attempts(), 3);
  assert.equal(r.ws.getStatus().usingPolling, true);
  const before = r.polls();
  for (const fn of r.intervals.keys()) fn();
  assert.equal(r.polls(), before + 1);
  task.receive({ type: 'AUTH_OK' });
  assert.equal(r.ws.getStatus().connected, true);
  assert.equal(r.listeners.size + r.timeouts.size, 0);
  assert.deepEqual([...r.intervals.values()], [25000]);
});

test('没有网络事件也会再试，未触发 onOpen 的连接超时后仍能恢复', async () => {
  const r = setup();
  delete r.wx.onNetworkStatusChange;
  await r.fallback();
  await r.fire(15000);
  const stale = r.tasks.at(-1);
  await r.fire(20000);
  assert.ok(stale.closed);
  assert.equal(r.ws.getStatus().usingPolling, true);
  await r.fire(15000);
  stale.open();
  const live = r.tasks.at(-1);
  live.open();
  live.receive({ type: 'AUTH_OK' });
  assert.equal(r.ws.getStatus().connected, true);
  assert.equal(r.attempts(), 4);
});

test('退出后台时清理恢复任务，迟到的网络事件不能唤起连接', async () => {
  const r = setup();
  await r.fallback();
  const [late] = r.listeners;
  r.ws.disconnect('background');
  assert.equal(r.listeners.size + r.timeouts.size + r.intervals.size, 0);
  late?.({ isConnected: true });
  assert.equal(r.attempts(), 2);
  assert.equal(r.ws.getStatus().state, 'closed');
});

test('连接数超限只轮询，登录失效停止同步，均不再自动建连', async () => {
  for (const code of [42901, 40101, 40302]) {
    const r = setup();
    await r.fallback();
    await r.fire(15000);
    const task = r.tasks.at(-1);
    task.open();
    task.receive({ type: 'ERROR', code });
    r.network(true);
    assert.equal(r.ws.getStatus().state, code === 42901 ? 'polling' : 'closed');
    assert.equal(r.attempts(), 3);
    assert.equal(r.listeners.size + r.timeouts.size, 0);
    assert.equal(r.intervals.size, code === 42901 ? 1 : 0);
  }
});

test('持续掉线与网络抖动不重置轮询，旧的定时回调不重复连接', async () => {
  const r = setup();
  await r.fallback();
  const [lateRetry] = r.timeouts.keys();
  const [poll] = r.intervals.keys();
  r.network(true);
  await Promise.resolve();
  r.tasks.at(-1).end();
  lateRetry();
  assert.equal(r.attempts(), 3);
  assert.deepEqual([...r.intervals.keys()], [poll]);
  assert.equal(r.listeners.size, 1);
  await r.fire(15000);
  assert.equal(r.attempts(), 4);
  r.tasks.at(-1).open();
  await r.fire(10000);
  assert.equal(r.tasks.at(-1).closed, true);
  assert.equal(r.ws.getStatus().usingPolling, true);
  assert.deepEqual([...r.timeouts.values()], [15000]);
  r.ws.disconnect();
});

test('普通短时断线一次重试成功，不进入轮询', async () => {
  const r = setup();
  r.ws.connect();
  await Promise.resolve();
  r.tasks[0].open();
  r.tasks[0].receive({ type: 'AUTH_OK' });
  r.tasks[0].end();
  await r.fire(1000);
  r.tasks[1].open();
  r.tasks[1].receive({ type: 'AUTH_OK' });
  assert.equal(r.ws.getStatus().connected, true);
  assert.equal(r.attempts(), 2);
  assert.equal(r.polls() + r.listeners.size + r.timeouts.size, 0);
  r.ws.disconnect();
});
