// 拾光同频微信小程序宿主入口（V3 分包架构）。
// 统一初始化环境、鉴权、网络网关、配置缓存、WebSocket 实时通信、未读角标、校园风物服务与页面路由；
// 主包仅同步装配主包模块，分包模块（scenery / memory / agent）按需通过 getServices() 获取宿主公共能力，
// 避免主包反向 require 分包文件导致的微信小程序冷启动报错。

const { resolveEnv } = require('./config/env');
const { createRouter } = require('./services/router');
const { createAuthService } = require('./services/auth');
const { createHttpClient } = require('./services/request');
const { createConfigService } = require('./services/config');
const { createWsClient } = require('./services/ws');
const { createUnreadService } = require('./services/unread');
const { createSceneryService } = require('./services/scenery');
const postClient = require('./modules/post/services/client');
const interactionClient = require('./modules/search-comment/services/client');

let activeServices = null;
let initializedCloudEnv = '';

function initCloudBase(env, wxApi) {
  const api = wxApi || (typeof wx !== 'undefined' ? wx : null);
  if (!env || !env.cloudEnv || !api || !api.cloud || typeof api.cloud.init !== 'function') {
    return false;
  }
  if (initializedCloudEnv === env.cloudEnv) {
    return true;
  }
  try {
    api.cloud.init({
      env: env.cloudEnv,
      traceUser: true
    });
    initializedCloudEnv = env.cloudEnv;
    return true;
  } catch (_) {
    return false;
  }
}

function bootstrapHost(overrides = {}) {
  const env = resolveEnv(overrides);
  const cloudReady = initCloudBase(env, overrides.wx);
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
    apiPathPrefix: env.apiPathPrefix,
    mode: env.mode,
    cloudEnv: env.cloudEnv,
    cloudService: env.cloudService,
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
  const scenery = overrides.scenery || createSceneryService({
    http,
    env
  });
  const ws = overrides.ws || createWsClient({
    wsBaseUrl: env.wsBaseUrl,
    maxReconnectAttempts: env.mode === 'cloud' ? 1 : undefined,
    container: env.mode === 'cloud' ? { env: env.cloudEnv, service: env.cloudService } : null,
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
      const app=typeof getApp==='function' && getApp();
      if(app)app.chatDrafts={};
      require('./services/cloud-images').clear();
      config.invalidate();
      ws.disconnect('session_cleared');
      unread.reset();
    }
  });
  http.configure({
    baseUrl: env.apiBaseUrl,
    apiPathPrefix: env.apiPathPrefix,
    mode: env.mode,
    cloudEnv: env.cloudEnv,
    cloudService: env.cloudService,
    auth
  });
  config.bind({ http });
  unread.bind({ http, auth });
  scenery.bind({ http, env });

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
    openPublish: (query) => router.openPublish(query),
    openSearch: () => router.openSearch(),
    openAgentChat: (prompt) => router.openAgentChat(prompt),
    openSceneryAlbum: (query) => router.openSceneryAlbum(query),
    openScenerySpot: (id) => router.openScenerySpot(id),
    // 发布页风物选择器复用宿主 scenery 服务，避免主包重复实现点位归一化。
    listScenerySpots: (query) => scenery.listSpots(query)
  }));

  interactionClient.configure(Object.assign({}, sharedAdapters, { uploadImage: path => http.uploadImage(path, 'file', 'POST') }));

  const services = {
    env,
    cloudReady,
    router,
    auth,
    http,
    config,
    ws,
    unread,
    scenery
  };

  // 立即更新活跃宿主实例，供分包模块（memory / agent / scenery）按需懒绑定与单元测试复用
  activeServices = services;
  return services;
}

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
    onHide() {
      const s = this.globalData.services;
      if (s && s.env.mode==='cloud') s.ws.disconnect('background');
    },
    onLaunch() {
      require('./services/cloud-images').clear();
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
