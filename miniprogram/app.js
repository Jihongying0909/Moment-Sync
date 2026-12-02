// 拾光同频微信小程序宿主入口（V2 完整版）。
// 统一初始化环境、鉴权、网络网关、配置缓存、WebSocket 实时通信、未读角标与页面路由，
// 并向印记、搜索评论、个人记忆馆与拾光助手子模块注入同一套公共适配器。

const { resolveEnv } = require('./config/env');
const { createRouter } = require('./services/router');
const { createAuthService } = require('./services/auth');
const { createHttpClient } = require('./services/request');
const { createConfigService } = require('./services/config');
const { createWsClient } = require('./services/ws');
const { createUnreadService } = require('./services/unread');
const postClient = require('./modules/post/services/client');
const interactionClient = require('./modules/search-comment/services/client');
const memoryClient = require('./modules/memory/services/client');
const agentClient = require('./modules/agent/services/client');

function bootstrapHost(overrides = {}) {
  const env = resolveEnv(overrides);
  const router = overrides.router || createRouter({
    wx: overrides.wx,
    getCurrentPages: overrides.getCurrentPages
  });
  const auth = overrides.auth || createAuthService({
    storage: overrides.storage,
    router
  });
  const http = overrides.http || createHttpClient({
    baseUrl: env.apiBaseUrl,
    auth,
    wx: overrides.wx
  });
  const config = overrides.config || createConfigService({
    http,
    ttlMs: overrides.configTtlMs,
    now: overrides.now
  });
  const unread = overrides.unread || createUnreadService({
    http,
    auth,
    wx: overrides.wx
  });
  const ws = overrides.ws || createWsClient({
    wsBaseUrl: env.wsBaseUrl,
    auth,
    wx: overrides.wx,
    onPoll: () => unread.refresh(),
    onAuthenticated: (_frame, meta) => {
      if (meta && meta.isReconnect) {
        unread.refresh().catch(() => {});
      }
    },
    onAuthFailure: (frame) => {
      const code = Number(frame && frame.code);
      if (code === 40101 || code === 40302) {
        auth.requireLogin();
      }
    }
  });

  ws.onMessage((frame) => {
    unread.applyWsEvent(frame);
  });

  auth.bind({
    router,
    onSessionClear: () => {
      config.invalidate();
      ws.disconnect('session_cleared');
      unread.reset();
    }
  });
  http.configure({ baseUrl: env.apiBaseUrl, auth });
  config.bind({ http });
  unread.bind({ http, auth });

  const sharedAdapters = {
    baseUrl: env.apiBaseUrl,
    getToken: () => auth.getToken(),
    onUnauthorized: () => auth.requireLogin(),
    request: (opts) => http.rawRequest(opts),
    loadTags: () => config.listTags(),
    openPost: (id) => router.openDetail(id)
  };

  postClient.configure(Object.assign({}, sharedAdapters, {
    upload: (opts) => http.rawUpload(opts),
    loadMoods: () => config.listMoods(),
    loadLocations: () => config.listLocations(),
    openHome: () => router.openHome({ relaunch: true }),
    openPublish: () => router.openPublish(),
    openSearch: () => router.openSearch(),
    openAgentChat: () => router.openAgentChat()
  }));

  interactionClient.configure(sharedAdapters);

  memoryClient.configure({
    request: (opts) => http.request(opts),
    uploadImage: (filePath) => http.uploadImage(filePath, 'file', 'POST'),
    getUser: () => auth.getUser(),
    openPost: (id) => router.openDetail(id),
    openStoryDetail: (id) => router.openStoryDetail(id),
    openStoryEditor: (id) => router.openStoryEditor(id),
    openUserProfile: (id) => router.openUserProfile(id)
  });

  agentClient.configure({
    request: (opts) => http.request(opts),
    openPost: (id) => router.openDetail(id),
    openStoryDetail: (id) => router.openStoryDetail(id),
    openUserProfile: (id) => router.openUserProfile(id)
  });

  return {
    env,
    router,
    auth,
    http,
    config,
    ws,
    unread,
    memory: memoryClient,
    agent: agentClient
  };
}

let activeServices = null;

function getServices() {
  if (typeof getApp === 'function') {
    const app = getApp({ allowDefault: true });
    if (app && app.globalData && app.globalData.services) {
      return app.globalData.services;
    }
  }
  if (!activeServices) {
    activeServices = bootstrapHost();
  }
  return activeServices;
}

if (typeof App === 'function') {
  App({
    globalData: {
      services: null
    },
    onLaunch() {
      activeServices = bootstrapHost();
      this.globalData.services = activeServices;
    },
    onShow() {
      const services = this.globalData.services || activeServices;
      if (services && services.auth && services.auth.isAuthenticated()) {
        services.unread.refresh().catch(() => {});
        const status = services.ws.getStatus();
        if (status.state === 'idle' || status.state === 'closed') {
          services.ws.connect();
        }
      }
    }
  });
}

module.exports = {
  bootstrapHost,
  getServices
};
