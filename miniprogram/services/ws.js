// 统一实时通信层（/ws/chat），严格对齐后端 PR #14 WebSocket 协议：
// 1. 握手 GET 使用纯 /ws/chat 地址（不在 URL 查询参数或握手 Header 中携带 JWT）；
// 2. onOpen 后首条消息必须发送 {"type":"AUTH","requestId":"...","token":"<JWT>"}；
// 3. 收到服务端 {"type":"AUTH_OK"} 后才进入 connected 状态并开启 PING 心跳；
// 4. 收到 40101（登录失效/改密撤销）或 40302（账号禁用）立即停止重连并交由上层处理；
// 5. 异常断线走指数退避重连，超过上限或环境不支持时自动降级为 HTTP 轮询兜底。

const DEFAULT_HEARTBEAT_MS = 25000;
const DEFAULT_AUTH_TIMEOUT_MS = 10000;
const DEFAULT_BASE_RECONNECT_MS = 1000;
const DEFAULT_MAX_RECONNECT_MS = 30000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 4;
const DEFAULT_POLL_INTERVAL_MS = 15000;
const CLOUD_RECOVERY_MS = 15000;
const CLOUD_OPEN_TIMEOUT_MS = 20000;

function parseFrame(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return { type: 'RAW', data: raw };
  }
}

// 去除 URL 中可能残留的查询参数（避免 JWT 泄露到 URL 或代理日志）
function sanitizeWsUrl(baseUrl) {
  return String(baseUrl || '').trim().split('?')[0];
}

function createWsClient(deps = {}) {
  let wsBaseUrl = deps.wsBaseUrl === '' ? '' : sanitizeWsUrl(deps.wsBaseUrl || 'ws://localhost:8080/ws/chat');
  let auth = deps.auth || null;
  let onPoll = typeof deps.onPoll === 'function' ? deps.onPoll : null;
  let onAuthFailure = typeof deps.onAuthFailure === 'function' ? deps.onAuthFailure : null;
  let onAuthenticated = typeof deps.onAuthenticated === 'function' ? deps.onAuthenticated : null;

  const getWx = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);
  const scheduleTimeout = deps.setTimeout || setTimeout;
  const cancelTimeout = deps.clearTimeout || clearTimeout;
  const scheduleInterval = deps.setInterval || setInterval;
  const cancelInterval = deps.clearInterval || clearInterval;

  const heartbeatMs = deps.heartbeatMs || DEFAULT_HEARTBEAT_MS;
  const authTimeoutMs = deps.authTimeoutMs || DEFAULT_AUTH_TIMEOUT_MS;
  const baseReconnectMs = deps.baseReconnectMs || DEFAULT_BASE_RECONNECT_MS;
  const maxReconnectMs = deps.maxReconnectMs || DEFAULT_MAX_RECONNECT_MS;
  const maxReconnectAttempts = deps.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
  const pollIntervalMs = deps.pollIntervalMs || DEFAULT_POLL_INTERVAL_MS;

  const messageListeners = new Set();
  const statusListeners = new Set();
  const pollListeners = new Set();

  let socketTask = null;
  let state = 'idle'; // idle | connecting | authenticating | connected | reconnecting | polling | closed
  let authenticated = false;
  let hasConnectedOnce = false;
  let reconnectAttempts = 0;
  let manualClose = false;
  let reqSeq = 0;

  let heartbeatTimer = null;
  let authTimer = null;
  let reconnectTimer = null;
  let pollTimer = null;
  let cancelRecovery = null;

  function nextRequestId(prefix) {
    reqSeq += 1;
    return `${prefix}-${reqSeq}`;
  }

  function configure(options = {}) {
    if (options.wsBaseUrl !== undefined) wsBaseUrl = sanitizeWsUrl(options.wsBaseUrl);
    if (options.auth) auth = options.auth;
    if (typeof options.onPoll === 'function') onPoll = options.onPoll;
    if (typeof options.onAuthFailure === 'function') onAuthFailure = options.onAuthFailure;
    if (typeof options.onAuthenticated === 'function') onAuthenticated = options.onAuthenticated;
  }

  function getStatus() {
    return {
      state,
      authenticated,
      reconnectAttempts,
      usingPolling: state === 'polling',
      connected: state === 'connected' && authenticated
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

  function clearHeartbeatTimer() {
    if (heartbeatTimer !== null) {
      cancelInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function clearAuthTimer() {
    if (authTimer !== null) {
      cancelTimeout(authTimer);
      authTimer = null;
    }
  }

  function clearTimers() {
    if (cancelRecovery) cancelRecovery();
    clearHeartbeatTimer();
    clearAuthTimer();
    if (reconnectTimer !== null) {
      cancelTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pollTimer !== null) {
      cancelInterval(pollTimer);
      pollTimer = null;
    }
  }

  function sendRaw(task, payload) {
    if (!task || typeof task.send !== 'function') return false;
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
    try {
      task.send({ data: serialized });
      return true;
    } catch (_) {
      return false;
    }
  }

  function startHeartbeat() {
    clearHeartbeatTimer();
    heartbeatTimer = scheduleInterval(() => {
      if (state === 'connected' && authenticated) {
        send({ type: 'PING', requestId: nextRequestId('ping') });
      }
    }, heartbeatMs);
  }

  function triggerPoll(roomOnly=false) {
    if (state !== 'polling') return;
    if (auth && typeof auth.getToken === 'function' && !auth.getToken()) return;
    // 聊天室与宿主角标共用同一轮询时钟，任一请求失败不影响其他监听者。
    for (const listener of (roomOnly ? pollListeners : [onPoll, ...pollListeners])) {
      if (!listener) continue;
      try {
        Promise.resolve(listener()).catch(() => {});
      } catch (_) {
        // 下轮继续同步
      }
    }
  }

  function subscribePoll(listener) {
    pollListeners.add(listener);
    return () => pollListeners.delete(listener);
  }

  function enterPollingFallback() {
    clearHeartbeatTimer();
    clearAuthTimer();
    if (pollTimer !== null) return;
    authenticated = false;
    setState('polling');
    triggerPoll();
    // Keep the inbox at 15s. Update a visible room every 3s while the socket is unavailable.
    if (deps.container && !deps.pollIntervalMs) {
      let tick = 0;
      pollTimer = scheduleInterval(() => triggerPoll(++tick % 5 !== 0), 3000);
    } else {
      pollTimer = scheduleInterval(triggerPoll, pollIntervalMs);
    }
  }

  function computeBackoffDelay(attempt) {
    const exp = Math.max(0, attempt - 1);
    return Math.min(maxReconnectMs, baseReconnectMs * Math.pow(2, exp));
  }

  // 只在云连接异常且快速重试耗尽时恢复。缺少连接能力、连接数超限仍只轮询。
  function scheduleCloudRecovery() {
    if (manualClose || cancelRecovery || state !== 'polling') return;
    const api = getWx();
    const listening = api && typeof api.onNetworkStatusChange === 'function'
      && typeof api.offNetworkStatusChange === 'function';
    const timer = scheduleTimeout(retry, CLOUD_RECOVERY_MS);

    function retry() {
      if (cancelRecovery !== cancel) return;
      cancel();
      openSocket();
    }
    function onNetwork(status) {
      if (status && status.isConnected) retry();
    }
    function cancel() {
      cancelRecovery = null;
      cancelTimeout(timer);
      if (listening) {
        try { api.offNetworkStatusChange(onNetwork); } catch (_) { /* 过期回调由 retry 忽略 */ }
      }
    }
    cancelRecovery = cancel;
    if (listening) {
      try { api.onNetworkStatusChange(onNetwork); } catch (_) { /* 保留定时重试 */ }
    }
  }

  function scheduleReconnect() {
    if (manualClose) return;
    if (auth && typeof auth.getToken === 'function' && !auth.getToken()) {
      disconnect('missing_token');
      return;
    }
    if (reconnectAttempts >= maxReconnectAttempts) {
      enterPollingFallback();
      if (deps.container && maxReconnectAttempts > 0) scheduleCloudRecovery();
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

  function closeTaskSilently(task, code = 1000, reason = 'normal') {
    if (task && typeof task.close === 'function') {
      try {
        task.close({ code, reason });
      } catch (_) {
        // 忽略关闭过程中的环境异常
      }
    }
  }

  function handleFatalAuthError(frame) {
    manualClose = true;
    authenticated = false;
    reconnectAttempts = 0;
    clearTimers();
    const active = socketTask;
    socketTask = null;
    closeTaskSilently(active, 1000, 'auth_rejected');
    setState('closed');
    if (typeof onAuthFailure === 'function') {
      try {
        onAuthFailure(frame);
      } catch (_) {
        // 忽略鉴权失败回调异常
      }
    }
  }

  function openSocket() {
    const token = auth && typeof auth.getToken === 'function' ? auth.getToken() : '';
    if (!token) {
      disconnect('missing_token');
      return false;
    }

    const api = getWx();
    const container = deps.container;
    const supported = api && (container
      ? api.cloud && typeof api.cloud.connectContainer === 'function'
      : typeof api.connectSocket === 'function');
    if (!wsBaseUrl || !supported) {
      enterPollingFallback();
      return false;
    }

    manualClose = false;
    authenticated = false;
    // 恢复期间仍走 HTTP 收发、已读和轮询，直到服务端确认 AUTH_OK。
    if (pollTimer === null) setState(reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    if (container) {
      // 云托管异步返回 socketTask，退出或切换账号后丢弃过期连接。
      const pending = {};
      socketTask = pending;
      function failed() {
        if (socketTask !== pending) return;
        socketTask = null;
        clearAuthTimer();
        scheduleReconnect();
      }
      authTimer = scheduleTimeout(failed, CLOUD_OPEN_TIMEOUT_MS);
      try {
        api.cloud.connectContainer({
          config: { env: container.env }, service: container.service, path: '/ws/chat'
        }).then(result => {
          const task = result && result.socketTask;
          if (socketTask !== pending || manualClose) {
            closeTaskSilently(task, 1000, 'cancelled');
            return;
          }
          if (!task || typeof task.onOpen !== 'function') {
            failed();
            return;
          }
          clearAuthTimer();
          socketTask = null;
          attachSocket(task, token);
        }, failed);
        return true;
      } catch (_) {
        failed();
        return false;
      }
    }
    try {
      return attachSocket(api.connectSocket({ url: sanitizeWsUrl(wsBaseUrl) }), token);
    } catch (_) {
      scheduleReconnect();
      return false;
    }
  }

  function attachSocket(task, token) {
    if (!task || typeof task.onOpen !== 'function') {
      enterPollingFallback();
      return false;
    }

    socketTask = task;
    if (deps.container) {
      // connectContainer 已返回任务但迟迟不触发 onOpen 时，也要能继续恢复。
      authTimer = scheduleTimeout(() => {
        if (socketTask !== task || authenticated) return;
        socketTask = null;
        closeTaskSilently(task, 1000, 'open_timeout');
        scheduleReconnect();
      }, CLOUD_OPEN_TIMEOUT_MS);
    }

    task.onOpen(() => {
      if (socketTask !== task) return;
      const freshToken = auth && typeof auth.getToken === 'function' ? auth.getToken() : token;
      if (!freshToken) {
        disconnect('missing_token');
        return;
      }
      if (pollTimer === null) setState('authenticating');
      clearAuthTimer();
      authTimer = scheduleTimeout(() => {
        if (socketTask !== task || authenticated) return;
        socketTask = null;
        closeTaskSilently(task, 1000, 'auth_timeout');
        scheduleReconnect();
      }, authTimeoutMs);

      const sent = sendRaw(task, {
        type: 'AUTH',
        requestId: nextRequestId('auth'),
        token: freshToken
      });
      if (!sent) {
        clearAuthTimer();
        socketTask = null;
        closeTaskSilently(task, 1000, 'auth_send_failed');
        scheduleReconnect();
      }
    });

    task.onMessage((res) => {
      if (socketTask !== task) return;
      const frame = parseFrame(res && res.data);
      if (!frame) return;
      const type = String(frame.type || '').toUpperCase();

      if (type === 'AUTH_OK') {
        clearAuthTimer();
        const isReconnect = hasConnectedOnce;
        hasConnectedOnce = true;
        authenticated = true;
        reconnectAttempts = 0;
        if (pollTimer !== null) {
          cancelInterval(pollTimer);
          pollTimer = null;
        }
        setState('connected');
        startHeartbeat();
        if (typeof onAuthenticated === 'function') {
          try {
            onAuthenticated(frame, { isReconnect });
          } catch (_) {
            // 忽略认证成功钩子异常
          }
        }
        emitMessage(frame);
        return;
      }

      if (type === 'PONG') {
        return;
      }

      if (type === 'ERROR') {
        const code = Number(frame.code);
        if (code === 40101 || code === 40302) {
          emitMessage(frame);
          handleFatalAuthError(frame);
          return;
        }
        if (code === 42901) {
          // 同账号连接数超上限：降级为 HTTP 轮询兜底，避免短时间反复抢占连接
          emitMessage(frame);
          socketTask = null;
          closeTaskSilently(task, 1000, 'session_limit');
          enterPollingFallback();
          return;
        }
      }

      emitMessage(frame);
    });

    task.onError(() => {
      if (socketTask !== task) return;
      clearHeartbeatTimer();
      clearAuthTimer();
      authenticated = false;
      socketTask = null;
      scheduleReconnect();
    });

    task.onClose(() => {
      if (socketTask !== task) return;
      clearHeartbeatTimer();
      clearAuthTimer();
      authenticated = false;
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
    if (socketTask || state === 'connected' || state === 'connecting' || state === 'authenticating') {
      return true;
    }
    if (cancelRecovery) {
      cancelRecovery();
      return openSocket();
    }
    manualClose = false;
    reconnectAttempts = 0;
    clearTimers();
    return openSocket();
  }

  function disconnect(reason = 'manual_close') {
    manualClose = true;
    authenticated = false;
    reconnectAttempts = 0;
    clearTimers();
    const active = socketTask;
    socketTask = null;
    closeTaskSilently(active, 1000, reason);
    setState('closed');
  }

  // 仅在 AUTH_OK 认证完成后允许发送业务命令（SEND / READ / PING）
  function send(payload) {
    if (!socketTask || state !== 'connected' || !authenticated) {
      return false;
    }
    return sendRaw(socketTask, payload);
  }

  function sendChatMessage({ conversationId, messageType = 'TEXT', content, refPostId, requestId, clientMessageId } = {}) {
    const frame = {
      type: 'SEND',
      requestId: requestId || nextRequestId('send'),
      conversationId: String(conversationId || ''),
      messageType: String(messageType || 'TEXT')
    };
    if (clientMessageId) frame.clientMessageId = clientMessageId;
    if (content !== undefined && content !== null) frame.content = String(content);
    if (refPostId !== undefined && refPostId !== null && refPostId !== '') frame.refPostId = String(refPostId);
    return send(frame) ? frame.requestId : '';
  }

  function sendRead({ conversationId, lastReadMessageId, requestId } = {}) {
    const frame = {
      type: 'READ',
      requestId: requestId || nextRequestId('read'),
      conversationId: String(conversationId || ''),
      lastReadMessageId: String(lastReadMessageId || '')
    };
    return send(frame) ? frame.requestId : '';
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
    sendChatMessage,
    sendRead,
    onMessage,
    onStatus,
    onPoll: subscribePoll,
    getStatus,
    computeBackoffDelay
  };
}

const defaultWs = createWsClient();

module.exports = Object.assign(
  { createWsClient, sanitizeWsUrl, parseFrame },
  defaultWs
);
