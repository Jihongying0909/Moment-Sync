// 第四周 CloudBase 云端接入与公共层双模式适配测试（手册 4.1 节）
const assert = require('node:assert/strict');
const test = require('node:test');

const {
  resolveEnv,
  REQUEST_MODE_STORAGE_KEY,
  BASE_URL_STORAGE_KEY,
  CLOUD_ENV_STORAGE_KEY,
  CLOUD_SERVICE_STORAGE_KEY
} = require('../config/env');
const { createHttpClient } = require('../services/request');
const { createWsClient } = require('../services/ws');
const { bootstrapHost } = require('../app');

function createStorageMock(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k)
  };
}

test('resolveEnv supports local http, CloudBase HTTPS domain derivation, and cloud callContainer mode with safe fallback', () => {
  const localEnv = resolveEnv({ storage: createStorageMock() });
  assert.equal(localEnv.mode, 'http');
  assert.equal(localEnv.apiBaseUrl, 'http://localhost:8080/api');
  assert.equal(localEnv.wsBaseUrl, 'ws://localhost:8080/ws/chat');

  // 配置不完整（缺少 service 名）时，安全回退为 http，不阻塞本地调试
  const partialCloud = resolveEnv({
    mode: 'cloud',
    cloudEnv: 'prod-szu-001',
    cloudService: ''
  });
  assert.equal(partialCloud.mode, 'http');
  assert.equal(partialCloud.cloudEnv, 'prod-szu-001');

  // 完整 CloudBase 云托管 + HTTPS 媒体域名配置
  const cloudEnv = resolveEnv({
    storage: createStorageMock({
      [REQUEST_MODE_STORAGE_KEY]: 'cloud',
      [BASE_URL_STORAGE_KEY]: 'https://moment-sync.service.tcloudbase.com/api',
      [CLOUD_ENV_STORAGE_KEY]: 'prod-szu-001',
      [CLOUD_SERVICE_STORAGE_KEY]: 'moment-sync-backend'
    })
  });
  assert.equal(cloudEnv.mode, 'cloud');
  assert.equal(cloudEnv.apiPathPrefix, '/api');
  assert.equal(cloudEnv.wsBaseUrl, 'wss://moment-sync.service.tcloudbase.com/ws/chat');
  assert.equal(cloudEnv.cloudEnv, 'prod-szu-001');
  assert.equal(cloudEnv.cloudService, 'moment-sync-backend');
});

test('http client routes requests through wx.cloud.callContainer in cloud mode while keeping BIGINT strings and 401 guard', async () => {
  const containerCalls = [];
  let reloginHits = 0;

  const wxMock = {
    cloud: {
      callContainer(opts) {
        containerCalls.push(opts);
        if (opts.path === '/api/scenery/spots?campus=YUEHAI&month=12') {
          opts.success({
            statusCode: 200,
            data: { code: 0, message: 'success', data: { items: [{ id: '9007199254741234', name: '杜鹃山落羽杉' }] } }
          });
          return;
        }
        if (opts.path === '/api/posts' && opts.method === 'POST') {
          opts.success({
            statusCode: 200,
            data: { code: 0, message: 'success', data: { id: '9007199254749999' } }
          });
          return;
        }
        if (opts.path === '/api/users/me') {
          opts.success({
            statusCode: 401,
            data: { code: 40101, message: '登录已过期', data: null }
          });
          return;
        }
        opts.fail(new Error('unexpected callContainer path: ' + opts.path));
      }
    }
  };

  const http = createHttpClient({
    baseUrl: 'https://moment-sync.service.tcloudbase.com/api',
    apiPathPrefix: '/api',
    mode: 'cloud',
    cloudEnv: 'prod-szu-001',
    cloudService: 'moment-sync-backend',
    auth: {
      getToken: () => 'cloud-jwt',
      requireLogin: () => { reloginHits += 1; }
    },
    wx: wxMock
  });

  // GET 请求参数自动拼到 container path，保持 BIGINT 字符串
  const spots = await http.request({ path: '/scenery/spots', method: 'GET', data: { campus: 'YUEHAI', month: 12 } });
  assert.equal(spots.items[0].id, '9007199254741234');
  assert.equal(containerCalls[0].config.env, 'prod-szu-001');
  assert.equal(containerCalls[0].header['X-WX-SERVICE'], 'moment-sync-backend');
  assert.equal(containerCalls[0].header.Authorization, 'Bearer cloud-jwt');

  // POST 请求携带 body
  const created = await http.request({ path: '/posts', method: 'POST', data: { title: '云端测试' } });
  assert.equal(created.id, '9007199254749999');
  assert.deepEqual(containerCalls[1].data, { title: '云端测试' });

  // 401 自动触发重新登录
  await assert.rejects(() => http.request({ path: '/users/me' }), (err) => err.code === 40101);
  assert.equal(reloginHits, 1);
});

test('bootstrapHost initializes wx.cloud once when cloudEnv is configured and ws falls back to polling when wsBaseUrl is empty', () => {
  const cloudInits = [];
  let pollCount = 0;

  const wxMock = {
    cloud: {
      init(opts) { cloudInits.push(opts); },
      callContainer() {}
    }
  };

  const services = bootstrapHost({
    baseUrl: 'https://moment-sync.service.tcloudbase.com/api',
    wsBaseUrl: '',
    mode: 'cloud',
    cloudEnv: 'prod-szu-002',
    cloudService: 'moment-sync-backend',
    storage: createStorageMock(),
    wx: wxMock
  });

  assert.equal(services.cloudReady, true);
  assert.deepEqual(cloudInits, [{ env: 'prod-szu-002', traceUser: true }]);
  assert.equal(services.http.getMode(), 'cloud');

  // wsBaseUrl 为空时直接平滑降级为轮询兜底，不抛异常
  const ws = createWsClient({
    wsBaseUrl: '',
    auth: { getToken: () => 'live-token' },
    wx: wxMock,
    onPoll: () => { pollCount += 1; },
    setInterval: () => 1,
    clearInterval: () => {}
  });
  ws.connect();
  assert.equal(ws.getStatus().state, 'polling');
  assert.equal(ws.getStatus().usingPolling, true);
  assert.equal(pollCount, 1);
});
