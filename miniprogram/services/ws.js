// 统一实时通信层（/ws/chat）。
// 支持 JWT 握手鉴权、心跳保活、指数退避重连，并在长连接不可用时自动降级为 HTTP 轮询兜底。

const DEFAULT_HEARTBEAT_MS = 25000;
const DEFAULT_BASE_RECONNECT_MS = 1000;
const DEFAULT_MAX_RECONNECT_MS = 30000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 4;
const DEFAULT_POLL_INTERVAL_MS = 15000;

function parseFrame(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return { type: 'RAW', data: raw };
  }
}

function buildAuthWsUrl(baseUrl, token) {
  const cleanBase = String(baseUrl || '').trim();
  const cleanToken = String(token || '').trim();
  if (!cleanBase) return '';
  if (!cleanToken) return cleanBase;
  const separator = cleanBase.indexOf('?') === -1 ? '?' : '&';
  return `${cleanBase}${separator}token=${encodeURIComponent(cleanToken)}`;
}

function createWsClient(deps = {}) {
  let wsBaseUrl = String(deps.wsBaseUrl || 'ws://localhost:8080/ws/chat').trim();
  let auth = deps.auth || null;
  let onPoll = typeof deps.onPoll === 'function' ? deps.onPoll : null;

  const getWx = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);
  const scheduleTimeout = deps.setTimeout || setTimeout;
  const cancelTimeout = deps.clearTimeout || clearTimeout;
  const scheduleInterval = deps.setInterval || setInterval;
  const cancelInterval = deps.clearInterval || clearInterval;

  const heartbeatMs = deps.heartbeatMs || DEFAULT_HEARTBEAT_MS;
  const baseReconnectMs = deps.baseReconnectMs || DEFAULT_BASE_RECONNECT_MS;
  const maxReconnectMs = deps.maxReconnectMs || DEFAULT_MAX_RECONNECT_MS;
  const maxReconnectAttempts = deps.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
  const pollIntervalMs = deps.pollIntervalMs || DEFAULT_POLL_INTERVAL_MS;

  const messageListeners = new Set();
  const statusListeners = new Set();

  let socketTask = null;
  let state = 'idle'; // idle | connecting | connected | reconnecting | polling | closed
  let reconnectAttempts = 0;
  let manualClose = false;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  let pollTimer = null;

  function configure(options = {}) {
    if (options.wsBaseUrl) wsBaseUrl = String(options.wsBaseUrl).trim();
    if (options.auth) auth = options.auth;
    if (typeof options.onPoll === 'function') onPoll = options.onPoll;
  }

  function getStatus() {
    return {
      state,
      reconnectAttempts,
      usingPolling: state === 'polling',
      connected: state === 'connected'
    };
  }

  function setState(nextState) {
    if (state === nextState) return;
    state = nextState;
    const snapshot = getStatus();
    for (const listener of statusListeners) {
      try {
        listener(snapshot);
      } catch (_) {
        // 忽略单个状态监听者异常
      }
    }
  }

  function emitMessage(payload) {
    for (const listener of messageListeners) {
      try {
        listener(payload);
      } catch (_) {
        // 忽略单个消息监听者异常
      }
    }
  }

  function clearTimers() {
    if (heartbeatTimer !== null) {
      cancelInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer !== null) {
      cancelTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pollTimer !== null) {
      cancelInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startHeartbeat() {
    if (heartbeatTimer !== null) {
      cancelInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    heartbeatTimer = scheduleInterval(() => {
      if (state === 'connected') {
        send({ type: 'PING', timestamp: Date.now() });
      }
    }, heartbeatMs);
  }

  function triggerPoll() {
    if (typeof onPoll !== 'function') return;
    if (auth && typeof auth.getToken === 'function' && !auth.getToken()) return;
    try {
      Promise.resolve(onPoll()).catch(() => {});
    } catch (_) {
      // 轮询回调异常不影响定时循环
    }
  }

  function enterPollingFallback() {
    if (pollTimer !== null) {
      cancelInterval(pollTimer);
      pollTimer = null;
    }
    setState('polling');
    triggerPoll();
    pollTimer = scheduleInterval(triggerPoll, pollIntervalMs);
  }

  function computeBackoffDelay(attempt) {
    const exp = Math.max(0, attempt - 1);
    return Math.min(maxReconnectMs, baseReconnectMs * Math.pow(2, exp));
  }

  function scheduleReconnect() {
    if (manualClose) return;
    if (auth && typeof auth.getToken === 'function' && !auth.getToken()) {
      setState('closed');
      return;
    }
    if (reconnectAttempts >= maxReconnectAttempts) {
      enterPollingFallback();
      return;
    }
    reconnectAttempts += 1;
    const delay = computeBackoffDelay(reconnectAttempts);
    setState('reconnecting');
    if (reconnectTimer !== null) {
      cancelTimeout(reconnectTimer);
    }
    reconnectTimer = scheduleTimeout(() => {
      reconnectTimer = null;
      if (!manualClose) {
        openSocket();
      }
    }, delay);
  }

  function openSocket() {
    const token = auth && typeof auth.getToken === 'function' ? auth.getToken() : '';
    if (!token) {
      setState('closed');
      return false;
    }

    const api = getWx();
    if (!api || typeof api.connectSocket !== 'function') {
      enterPollingFallback();
      return false;
    }

    manualClose = false;
    setState(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let task = null;
    try {
      task = api.connectSocket({
        url: buildAuthWsUrl(wsBaseUrl, token),
        header: { Authorization: `Bearer ${token}` }
      });
    } catch (_) {
      scheduleReconnect();
      return false;
    }

    if (!task || typeof task.onOpen !== 'function') {
      enterPollingFallback();
      return false;
    }

    socketTask = task;

    task.onOpen(() => {
      if (socketTask !== task) return;
      reconnectAttempts = 0;
      if (pollTimer !== null) {
        cancelInterval(pollTimer);
        pollTimer = null;
      }
      setState('connected');
      // 同步发送首帧鉴权消息，兼容同时支持查询参数与首帧 JWT 的后端实现。
      send({ type: 'AUTH', token });
      startHeartbeat();
    });

    task.onMessage((res) => {
      if (socketTask !== task) return;
      const frame = parseFrame(res && res.data);
      if (!frame) return;
      if (frame.type === 'PONG') return;
      emitMessage(frame);
    });

    task.onError(() => {
      if (socketTask !== task) return;
      if (heartbeatTimer !== null) {
        cancelInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      socketTask = null;
      scheduleReconnect();
    });

    task.onClose(() => {
      if (socketTask !== task) return;
      if (heartbeatTimer !== null) {
        cancelInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      socketTask = null;
      if (!manualClose) {
        scheduleReconnect();
      } else {
        setState('closed');
      }
    });

    return true;
  }

  function connect() {
    if (state === 'connected' || state === 'connecting') {
      return true;
    }
    manualClose = false;
    reconnectAttempts = 0;
    clearTimers();
    return openSocket();
  }

  function disconnect(reason = 'manual_close') {
    manualClose = true;
    reconnectAttempts = 0;
    clearTimers();
    const active = socketTask;
    socketTask = null;
    if (active && typeof active.close === 'function') {
      try {
        active.close({ code: 1000, reason });
      } catch (_) {
        // 忽略关闭过程中的环境异常
      }
    }
    setState('closed');
  }

  function send(payload) {
    if (!socketTask || state !== 'connected' || typeof socketTask.send !== 'function') {
      return false;
    }
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
    try {
      socketTask.send({ data: serialized });
      return true;
    } catch (_) {
      return false;
    }
  }

  function onMessage(listener) {
    if (typeof listener !== 'function') return () => {};
    messageListeners.add(listener);
    return () => messageListeners.delete(listener);
  }

  function onStatus(listener) {
    if (typeof listener !== 'function') return () => {};
    statusListeners.add(listener);
    return () => statusListeners.delete(listener);
  }

  return {
    configure,
    connect,
    disconnect,
    send,
    onMessage,
    onStatus,
    getStatus,
    computeBackoffDelay
  };
}

const defaultWs = createWsClient();

module.exports = Object.assign(
  { createWsClient, buildAuthWsUrl, parseFrame },
  defaultWs
);
