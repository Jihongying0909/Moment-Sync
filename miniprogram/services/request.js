// 统一网络请求与文件上传网关。
// 同时支持本地/HTTPS 直连（wx.request）与微信 CloudBase 云托管（wx.cloud.callContainer），
// 业务页面无需硬编码后端地址；全链路透传字符串 BIGINT ID 与统一 401/40302 登录联动。

function createApiError(message, code, statusCode) {
  const error = new Error(message || '请求失败，请稍后重试');
  error.code = code ?? 'UNKNOWN';
  if (statusCode !== undefined) error.statusCode = statusCode;
  return error;
}

function parseBody(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function extractUploadUrl(data) {
  if (typeof data === 'string') return data.trim();
  if (!data || typeof data !== 'object') return '';
  return String(data.url || data.imageUrl || data.mediaUrl || '').trim();
}

function appendQueryToPath(pathWithQuery, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return pathWithQuery;
  const pairs = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null || v === '') continue;
    pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  if (!pairs.length) return pathWithQuery;
  return `${pathWithQuery}${pathWithQuery.includes('?') ? '&' : '?'}${pairs.join('&')}`;
}

function extractContainerPath(url, baseUrl, apiPathPrefix = '/api') {
  const raw = String(url || '').trim();
  if (!raw) return apiPathPrefix;
  if (raw.startsWith('/')) return raw;
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  if (cleanBase && raw.startsWith(cleanBase)) {
    const suffix = raw.slice(cleanBase.length);
    return `${apiPathPrefix}${suffix.startsWith('/') || suffix.startsWith('?') || !suffix ? suffix : `/${suffix}`}`;
  }
  const match = raw.match(/^https?:\/\/[^/]+(\/.*)?$/i);
  return (match && match[1]) ? match[1] : raw;
}

function createHttpClient(deps = {}) {
  let baseUrl = String(deps.baseUrl || 'http://localhost:8080/api').replace(/\/+$/, '');
  let apiPathPrefix = String(deps.apiPathPrefix || '/api').replace(/\/+$/, '') || '/api';
  let mode = deps.mode === 'cloud' ? 'cloud' : 'http';
  let cloudEnv = String(deps.cloudEnv || '').trim();
  let cloudService = String(deps.cloudService || '').trim();
  let auth = deps.auth || null;
  const getTransport = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);

  function configure(options = {}) {
    if (options.baseUrl) {
      baseUrl = String(options.baseUrl).trim().replace(/\/+$/, '');
    }
    if (options.apiPathPrefix) {
      apiPathPrefix = String(options.apiPathPrefix).trim().replace(/\/+$/, '') || '/api';
    }
    if (options.mode === 'cloud' || options.mode === 'http') {
      mode = options.mode;
    }
    if (options.cloudEnv !== undefined) {
      cloudEnv = String(options.cloudEnv || '').trim();
    }
    if (options.cloudService !== undefined) {
      cloudService = String(options.cloudService || '').trim();
    }
    if (options.auth) {
      auth = options.auth;
    }
  }

  function getBaseUrl() {
    return baseUrl;
  }

  function getMode() {
    return mode;
  }

  function canUseCloudContainer(api) {
    return mode === 'cloud'
      && Boolean(cloudEnv && cloudService)
      && Boolean(api && api.cloud && typeof api.cloud.callContainer === 'function');
  }

  function rawRequest(options) {
    const api = getTransport();
    if (canUseCloudContainer(api)) {
      const method = String((options && options.method) || 'GET').toUpperCase();
      let containerPath = extractContainerPath(options && options.url, baseUrl, apiPathPrefix);
      const header = Object.assign({ 'X-WX-SERVICE': cloudService }, (options && options.header) || {});
      const callOpts = {
        config: { env: cloudEnv },
        path: containerPath,
        header,
        method,
        timeout: (options && options.timeout) || 15000,
        success: options && options.success,
        fail: options && options.fail
      };
      if (options && options.data !== undefined) {
        if (method === 'GET') {
          callOpts.path = appendQueryToPath(containerPath, options.data);
        } else {
          callOpts.data = options.data;
        }
      }
      return api.cloud.callContainer(callOpts);
    }

    if (mode === 'cloud') {
      if (options && options.fail) options.fail(new Error('当前微信不支持云托管请求，请更新微信'));
      return null;
    }
    if (!api || typeof api.request !== 'function') {
      if (options && typeof options.fail === 'function') {
        options.fail(new Error('当前环境不支持 wx.request'));
      }
      return null;
    }
    return api.request(options);
  }

  function rawUpload(options) {
    const api = getTransport();
    if (mode === 'cloud') {
      if (options.url.endsWith('/files/videos')) {
        if (!api || !api.cloud || typeof api.cloud.uploadFile !== 'function') {
          options.success({statusCode:415,data:{code:41501,message:'当前微信版本暂不支持云存储视频上传，请升级微信'}});
          return;
        }
        const rawPath = String(options.filePath || '');
        const extMatch = /\.([A-Za-z0-9]+)$/.exec(rawPath);
        const rawExt = extMatch ? extMatch[1].toLowerCase() : 'mp4';
        const safeExt = /^(mp4|mov|m4v)$/.test(rawExt) ? rawExt : 'mp4';
        const cloudPath = 'videos/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + '.' + safeExt;
        const checkSize = () => new Promise((resolve, reject) => {
          if (typeof api.getFileSystemManager !== 'function') return resolve();
          try {
            api.getFileSystemManager().getFileInfo({
              filePath: rawPath,
              success: info => {
                if (info && info.size > 50 * 1024 * 1024) reject(new Error('单个视频不能超过 50 MB'));
                else resolve();
              },
              fail: () => resolve()
            });
          } catch (_) { resolve(); }
        });
        return checkSize().then(() => new Promise((resolve, reject) => {
          const uploadOpts = {
            cloudPath,
            filePath: rawPath,
            success: res => resolve(res),
            fail: err => reject(err)
          };
          if (cloudEnv) uploadOpts.config = { env: cloudEnv };
          api.cloud.uploadFile(uploadOpts);
        })).then(res => {
          const fileID = res && String(res.fileID || '').trim();
          if (!fileID) throw new Error('云存储未返回视频地址，请重试');
          options.success({
            statusCode: 200,
            data: { code: 0, message: 'success', data: { url: fileID, videoUrl: fileID } }
          });
        }).catch(error => options.success({
          statusCode: 400,
          data: { code: 40001, message: (error && (error.message || error.errMsg)) || '视频上传失败，请检查云存储权限或网络' }
        }));
      }
      if (!options.url.endsWith('/files/images')) {
        options.success({statusCode:415,data:{code:41501,message:'云联调版仅支持上传图片或视频'}});
        return;
      }
      return require('./cloud-images').encode(api, options.filePath).then(async base64 => {
        // Stay below the cloud gateway's 100 KiB request boundary including JSON overhead.
        const step = 88 * 1024;
        const count = Math.ceil(base64.length / step);
        const uploadId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
        const purpose = (options.formData || {}).purpose || 'GENERAL';
        for (let index=0; index<count; index++) {
          const res = await new Promise((resolve,reject) => rawRequest({
            url: baseUrl + '/cloud-images/segment', method:'POST', timeout:30000,
            data:{uploadId, purpose, index, count, data:base64.slice(index*step,(index+1)*step)},
            header:Object.assign({},options.header,{'Content-Type':'application/json'}),
            success:resolve, fail:reject
          }));
          const body = parseBody(res.data);
          if (!body || body.code !== 0 || index===count-1) return options.success(res);
        }
        throw Error('图片内容为空');
      }).catch(error=>options.success({statusCode:400,data:{code:40001,
        message:error.message || '图片上传中断，请重新选择图片'}}));
    }
    if (!api || typeof api.uploadFile !== 'function') {
      if (options && typeof options.fail === 'function') {
        options.fail(new Error('当前环境不支持 wx.uploadFile'));
      }
      return null;
    }
    return api.uploadFile(options);
  }

  function notifyUnauthorized() {
    if (auth && typeof auth.requireLogin === 'function') {
      auth.requireLogin();
    }
  }

  function request({ path, method = 'GET', data, header = {}, authRequired = true, timeout = 15000 } = {}) {
    return Promise.resolve().then(() => {
      const normalizedPath = String(path || '').startsWith('/') ? String(path) : `/${path || ''}`;
      const token = auth && typeof auth.getToken === 'function' ? auth.getToken() : '';

      if (authRequired && !token) {
        notifyUnauthorized();
        throw createApiError('请先登录后再操作', 40101, 401);
      }

      const headers = Object.assign({}, header);
      if (data !== undefined && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      if (token && !headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
      }

      return new Promise((resolve, reject) => {
        const reqOptions = {
          url: `${baseUrl}${normalizedPath}`,
          method,
          timeout,
          header: headers,
          success(res) {
            const body = parseBody(res.data);
            const code = body && body.code !== undefined ? body.code : undefined;

            if (res.statusCode === 401 || code === 40101) {
              if (authRequired || token) notifyUnauthorized();
              reject(createApiError((body && body.message) || '登录已失效，请重新登录', 40101, 401));
              return;
            }

            if (code === 40302) {
              if (authRequired || token) notifyUnauthorized();
              reject(createApiError((body && body.message) || '当前账号已被禁用', 40302, res.statusCode || 403));
              return;
            }

            if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
              resolve(body.data);
              return;
            }

            reject(createApiError(
              (body && body.message) || '请求失败，请稍后重试',
              code ?? res.statusCode,
              res.statusCode
            ));
          },
          fail() {
            reject(createApiError('网络连接失败，请检查后端服务与网络设置', 'NETWORK', 0));
          }
        };
        if (data !== undefined) {
          reqOptions.data = data;
        }
        rawRequest(reqOptions);
      });
    });
  }

  function uploadImage(filePath, fieldName = 'file', purpose = 'GENERAL') {
    return Promise.resolve().then(() => {
      const cleanPath = String(filePath || '').trim();
      if (!cleanPath) {
        throw createApiError('请先选择一张图片', 40001, 400);
      }
      const token = auth && typeof auth.getToken === 'function' ? auth.getToken() : '';
      if (!token) {
        notifyUnauthorized();
        throw createApiError('请先登录后再上传图片', 40101, 401);
      }

      return new Promise((resolve, reject) => {
        rawUpload({
          url: `${baseUrl}/files/images`,
          filePath: cleanPath,
          name: fieldName,
          formData: { purpose },
          timeout: 60000,
          header: { Authorization: `Bearer ${token}` },
          success(res) {
            const body = parseBody(res.data);
            const code = body && body.code !== undefined ? body.code : undefined;
            if (res.statusCode === 401 || code === 40101) {
              notifyUnauthorized();
              reject(createApiError((body && body.message) || '登录已失效，请重新登录', 40101, 401));
              return;
            }
            if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
              const url = extractUploadUrl(body.data);
              if (!url) {
                reject(createApiError('上传成功但未返回图片地址', 'UPLOAD_NO_URL', res.statusCode));
                return;
              }
              resolve(url);
              return;
            }
            reject(createApiError(
              (body && body.message) || '图片上传失败，请稍后重试',
              code ?? res.statusCode,
              res.statusCode
            ));
          },
          fail() {
            reject(createApiError('图片上传失败，请检查网络连接', 'NETWORK', 0));
          }
        });
      });
    });
  }

  return {
    configure,
    getBaseUrl,
    getMode,
    rawRequest,
    rawUpload,
    request,
    uploadImage
  };
}

const defaultHttp = createHttpClient();

module.exports = Object.assign(
  { createHttpClient, createApiError, extractUploadUrl, extractContainerPath, appendQueryToPath },
  defaultHttp
);
