// 环境与接口基础地址解析（含 HTTP API 与 WebSocket 地址派生）。
// 不硬编码任何密钥、密码或真实生产凭据。
const DEFAULT_API_BASE_URL = 'http://localhost:8080/api';
const BASE_URL_STORAGE_KEY = 'moment_sync_api_base_url';
const WS_BASE_URL_STORAGE_KEY = 'moment_sync_ws_base_url';

function normalizeBaseUrl(raw) {
  const value = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(value)) {
    return '';
  }
  return value;
}

function normalizeWsUrl(raw) {
  const value = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  if (!/^wss?:\/\/[^\s/$.?#].[^\s]*$/i.test(value)) {
    return '';
  }
  return value;
}

function deriveWsUrl(apiBaseUrl) {
  const clean = normalizeBaseUrl(apiBaseUrl) || DEFAULT_API_BASE_URL;
  const wsOriginAndPath = clean
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://')
    .replace(/\/api$/i, '');
  return `${wsOriginAndPath}/ws/chat`;
}

function resolveEnv(options = {}) {
  const storage = options.storage || (typeof wx !== 'undefined' ? wx : null);
  let override = '';
  let wsOverride = '';

  if (options.baseUrl) {
    override = normalizeBaseUrl(options.baseUrl);
  } else if (storage && typeof storage.getStorageSync === 'function') {
    try {
      override = normalizeBaseUrl(storage.getStorageSync(BASE_URL_STORAGE_KEY));
    } catch (_) {
      override = '';
    }
  }

  if (options.wsBaseUrl) {
    wsOverride = normalizeWsUrl(options.wsBaseUrl);
  } else if (storage && typeof storage.getStorageSync === 'function') {
    try {
      wsOverride = normalizeWsUrl(storage.getStorageSync(WS_BASE_URL_STORAGE_KEY));
    } catch (_) {
      wsOverride = '';
    }
  }

  const apiBaseUrl = override || DEFAULT_API_BASE_URL;
  const wsBaseUrl = wsOverride || deriveWsUrl(apiBaseUrl);

  return Object.freeze({
    apiBaseUrl,
    baseUrlStorageKey: BASE_URL_STORAGE_KEY,
    wsBaseUrl,
    wsBaseUrlStorageKey: WS_BASE_URL_STORAGE_KEY
  });
}

module.exports = {
  DEFAULT_API_BASE_URL,
  BASE_URL_STORAGE_KEY,
  WS_BASE_URL_STORAGE_KEY,
  normalizeBaseUrl,
  normalizeWsUrl,
  deriveWsUrl,
  resolveEnv
};
