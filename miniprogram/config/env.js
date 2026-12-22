// 环境与云端接入配置解析（支持本地 HTTP、CloudBase HTTPS 公网域名与微信云托管 callContainer）。
// 严禁在仓库中硬编码任何真实数据库密码、JWT 密钥、AppSecret 或大模型 API Key。
const release = require('./release');
const DEFAULT_REQUEST_MODE = release ? 'cloud' : 'http'; // 'http' | 'cloud'
const DEFAULT_API_BASE_URL = release ? '/api' : 'http://localhost:8080/api';
const DEFAULT_CLOUD_ENV = release ? release.env : ''; // 填入真实 CloudBase 环境 ID（如 prod-xxxx）后自动初始化 wx.cloud
const DEFAULT_CLOUD_SERVICE = release ? release.service : ''; // 填入微信云托管后端服务名（如 moment-sync-backend）

const REQUEST_MODE_STORAGE_KEY = 'moment_sync_request_mode';
const BASE_URL_STORAGE_KEY = 'moment_sync_api_base_url';
const WS_BASE_URL_STORAGE_KEY = 'moment_sync_ws_base_url';
const CLOUD_ENV_STORAGE_KEY = 'moment_sync_cloud_env';
const CLOUD_SERVICE_STORAGE_KEY = 'moment_sync_cloud_service';

function cleanStr(raw) {
  return typeof raw === 'string' ? raw.trim() : '';
}

function normalizeBaseUrl(raw) {
  const value = cleanStr(raw).replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(value)) {
    return '';
  }
  return value;
}

function normalizeWsUrl(raw) {
  const value = cleanStr(raw).replace(/\/+$/, '');
  if (!/^wss?:\/\/[^\s/$.?#].[^\s]*$/i.test(value)) {
    return '';
  }
  return value;
}

function normalizeRequestMode(raw) {
  const value = cleanStr(raw).toLowerCase();
  if (value === 'cloud' || value === 'http') return value;
  return '';
}

function deriveWsUrl(apiBaseUrl) {
  const clean = normalizeBaseUrl(apiBaseUrl) || DEFAULT_API_BASE_URL;
  const wsOriginAndPath = clean
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://')
    .replace(/\/api$/i, '');
  return `${wsOriginAndPath}/ws/chat`;
}

function extractApiPathPrefix(apiBaseUrl) {
  const clean = normalizeBaseUrl(apiBaseUrl) || DEFAULT_API_BASE_URL;
  const match = clean.match(/^https?:\/\/[^/]+(\/.*)?$/i);
  const pathPart = match && match[1] ? match[1].replace(/\/+$/, '') : '/api';
  return pathPart || '/api';
}

function readStorage(storage, key) {
  if (!storage || typeof storage.getStorageSync !== 'function') return '';
  try {
    return cleanStr(storage.getStorageSync(key));
  } catch (_) {
    return '';
  }
}

function resolveEnv(options = {}) {
  const storage = release ? null : options.storage || (typeof wx !== 'undefined' ? wx : null);

  const baseOverride = options.baseUrl
    ? normalizeBaseUrl(options.baseUrl)
    : normalizeBaseUrl(readStorage(storage, BASE_URL_STORAGE_KEY));

  const wsOverride = options.wsBaseUrl !== undefined
    ? normalizeWsUrl(options.wsBaseUrl)
    : normalizeWsUrl(readStorage(storage, WS_BASE_URL_STORAGE_KEY));

  const cloudEnv = options.cloudEnv !== undefined
    ? cleanStr(options.cloudEnv)
    : (readStorage(storage, CLOUD_ENV_STORAGE_KEY) || DEFAULT_CLOUD_ENV);

  const cloudService = options.cloudService !== undefined
    ? cleanStr(options.cloudService)
    : (readStorage(storage, CLOUD_SERVICE_STORAGE_KEY) || DEFAULT_CLOUD_SERVICE);

  const requestedMode = options.mode !== undefined
    ? normalizeRequestMode(options.mode)
    : (normalizeRequestMode(readStorage(storage, REQUEST_MODE_STORAGE_KEY)) || DEFAULT_REQUEST_MODE);

  // 仅当云环境 ID 与云托管服务名同时完整配置时启用 cloud 模式，避免配置不全阻塞本地调试
  const mode = requestedMode === 'cloud' && cloudEnv && cloudService ? 'cloud' : 'http';
  const apiBaseUrl = baseOverride || DEFAULT_API_BASE_URL;
  const wsBaseUrl = release ? '/ws/chat' : options.wsBaseUrl === '' ? '' : (wsOverride || deriveWsUrl(apiBaseUrl));
  const apiPathPrefix = extractApiPathPrefix(apiBaseUrl);

  return Object.freeze({
    mode,
    apiBaseUrl,
    apiPathPrefix,
    baseUrlStorageKey: BASE_URL_STORAGE_KEY,
    wsBaseUrl,
    wsBaseUrlStorageKey: WS_BASE_URL_STORAGE_KEY,
    cloudEnv,
    cloudService,
    requestModeStorageKey: REQUEST_MODE_STORAGE_KEY,
    cloudEnvStorageKey: CLOUD_ENV_STORAGE_KEY,
    cloudServiceStorageKey: CLOUD_SERVICE_STORAGE_KEY
  });
}

module.exports = {
  DEFAULT_REQUEST_MODE,
  DEFAULT_API_BASE_URL,
  DEFAULT_CLOUD_ENV,
  DEFAULT_CLOUD_SERVICE,
  REQUEST_MODE_STORAGE_KEY,
  BASE_URL_STORAGE_KEY,
  WS_BASE_URL_STORAGE_KEY,
  CLOUD_ENV_STORAGE_KEY,
  CLOUD_SERVICE_STORAGE_KEY,
  normalizeBaseUrl,
  normalizeWsUrl,
  normalizeRequestMode,
  deriveWsUrl,
  extractApiPathPrefix,
  resolveEnv
};
