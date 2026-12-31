// Keep canonical URLs in messages/forms. Resolve only at the image display boundary.
const ref = /^(?:http:\/\/(?:127\.0\.0\.1|localhost):8080)?\/api\/files\/(images|assets)\/([0-9a-f-]{36}\.(?:jpg|png))(\?ticket=[A-Za-z0-9._-]+)?$/;
const sceneryDemoRef = /^(?:https?:\/\/[^/]+)?\/uploads\/scenery\/([A-Za-z0-9][A-Za-z0-9_-]{0,80}\.(?:webp|jpg|jpeg|png))(?:[?#].*)?$/i;

const MAX_CONCURRENT = 6;
const PRIVATE_CACHE_LIMIT = 120;
const BATCH_WINDOW_MS = 25;
const BATCH_MAX_SIZE = 12;
const PREVIEW_SIBLING_BUDGET_MS = 600;

const files = new Map();
const sceneryFiles = new Map();
let epoch = 0;
let serial = 0;

let activeDownloads = 0;
const downloadWaiters = [];

function runLimited(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeDownloads += 1;
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          activeDownloads -= 1;
          const next = downloadWaiters.shift();
          if (next) next();
        });
    };
    if (activeDownloads < MAX_CONCURRENT) start();
    else downloadWaiters.push(start);
  });
}

function invoke(api, method, options) {
  return new Promise((resolve, reject) => api[method](Object.assign({}, options, { success: resolve, fail: reject })));
}

async function encode(api, path) {
  const fs = api.getFileSystemManager();
  let filePath = path;
  const size = async () => (await invoke(fs, 'getFileInfo', { filePath })).size;
  const info = await invoke(api, 'getImageInfo', { src: path });
  if (await size() > 768 * 1024 || info.width * info.height > 12000000 || !/^(jpeg|jpg|png)$/i.test(info.type || '')) {
    for (const width of [1600, 1024, 640]) {
      const compressedWidth = Math.max(1, Math.round(info.width * Math.min(1, width / Math.max(info.width, info.height))));
      const tmp = await invoke(api, 'compressImage', { src: path, quality: 78, compressedWidth });
      filePath = tmp.tempFilePath;
      if (await size() <= 768 * 1024) break;
    }
  }
  if (await size() > 3 * 1024 * 1024) throw new Error('请换一张小于 3 MB 的图片');
  return (await invoke(fs, 'readFile', { filePath, encoding: 'base64' })).data;
}

function clear() {
  epoch += 1;
  files.clear();
  if (typeof wx === 'undefined' || !wx.env || !wx.getFileSystemManager) return;
  const fs = wx.getFileSystemManager();
  const dirPath = wx.env.USER_DATA_PATH;
  try {
    fs.readdirSync(dirPath).filter(n => /^moment-img-\d+-\d+\.(jpg|png)$/.test(n)).forEach(n => {
      fs.unlink({ filePath: dirPath + '/' + n, fail() {} });
    });
  } catch (_) {}
}

function getFsAndRoot() {
  if (typeof wx === 'undefined' || !wx.env || !wx.env.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function') {
    return null;
  }
  return { fs: wx.getFileSystemManager(), root: wx.env.USER_DATA_PATH };
}

function sceneryDiskCandidates(name) {
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9_-]/g, '_');
  const origExt = dot > 0 ? name.slice(dot + 1).toLowerCase() : 'jpg';
  const list = [`ms-scenery-${stem}.jpg`];
  if (origExt && origExt !== 'jpg' && origExt !== 'jpeg') {
    list.push(`ms-scenery-${stem}.${origExt}`);
  }
  return { stem, list };
}

function findCachedSceneryFile(name) {
  const env = getFsAndRoot();
  if (!env || typeof env.fs.accessSync !== 'function') return '';
  const { list } = sceneryDiskCandidates(name);
  for (const fn of list) {
    const full = env.root + '/' + fn;
    try {
      env.fs.accessSync(full);
      return full;
    } catch (_) {}
  }
  return '';
}

async function writeSceneryFile(name, base64, ext) {
  const env = getFsAndRoot();
  if (!env) throw Error('文件系统不可用');
  const { stem } = sceneryDiskCandidates(name);
  const safeExt = /^(jpg|png|webp)$/i.test(ext || '') ? String(ext).toLowerCase() : 'jpg';
  const filePath = `${env.root}/ms-scenery-${stem}.${safeExt}`;
  await invoke(env.fs, 'writeFile', { filePath, data: base64, encoding: 'base64' });
  return filePath;
}

async function download(s, match, generation, preview) {
  const path = '/cloud-images/' + match[1] + '/' + match[2] + (match[3] || '');
  const parts = [];
  for (let part = 0; part < 22; part += 1) {
    if (epoch !== generation) throw Error('账号已切换');
    const chunk = await s.http.request({ path: path + (match[3] ? '&' : '?') + 'part=' + part + (preview ? '&preview=true' : ''), timeout: 30000 });
    if (!chunk || !chunk.base64 || epoch !== generation) throw Error('无法读取图片');
    parts.push(chunk.base64);
    if (!chunk.more) {
      const filePath = wx.env.USER_DATA_PATH + '/moment-img-' + Date.now() + '-' + (++serial) + match[2].slice(-4);
      const fs = wx.getFileSystemManager();
      await invoke(fs, 'writeFile', { filePath, data: parts.join(''), encoding: 'base64' });
      if (epoch !== generation) {
        fs.unlink({ filePath, fail() {} });
        throw Error('账号已切换');
      }
      return filePath;
    }
  }
  throw Error('图片过大');
}

async function downloadScenerySingle(s, name) {
  const parts = [];
  let ext = 'jpg';
  for (let part = 0; part < 12; part += 1) {
    const chunk = await s.http.request({
      path: `/cloud-images/scenery/${encodeURIComponent(name)}?part=${part}`,
      method: 'GET',
      authRequired: false,
      timeout: 30000
    });
    if (!chunk || !chunk.base64) throw Error('无法读取风物图片');
    if (chunk.ext) ext = chunk.ext;
    parts.push(chunk.base64);
    if (!chunk.more) {
      return writeSceneryFile(name, parts.join(''), ext);
    }
  }
  throw Error('风物图片过大');
}

let batchTimer = null;
let pendingBatch = [];

function scheduleSceneryBatch(s, name) {
  return new Promise((resolve, reject) => {
    pendingBatch.push({ s, name, resolve, reject });
    if (pendingBatch.length >= BATCH_MAX_SIZE) {
      if (batchTimer) {
        clearTimeout(batchTimer);
        batchTimer = null;
      }
      flushSceneryBatch();
      return;
    }
    if (!batchTimer) {
      batchTimer = setTimeout(() => {
        batchTimer = null;
        flushSceneryBatch();
      }, BATCH_WINDOW_MS);
    }
  });
}

function flushSceneryBatch() {
  if (!pendingBatch.length) return;
  const batch = pendingBatch.splice(0, BATCH_MAX_SIZE);
  if (pendingBatch.length && !batchTimer) {
    batchTimer = setTimeout(() => {
      batchTimer = null;
      flushSceneryBatch();
    }, BATCH_WINDOW_MS);
  }
  const s = batch[0].s;
  const names = Array.from(new Set(batch.map(item => item.name)));

  runLimited(async () => {
    let itemsMap = null;
    try {
      const resp = await s.http.request({
        path: '/cloud-images/scenery-batch',
        method: 'POST',
        data: { names },
        authRequired: false,
        timeout: 30000
      });
      if (resp && resp.items && typeof resp.items === 'object') {
        itemsMap = resp.items;
      }
    } catch (_) {
      // 兼容旧后端或偶发超时，降级逐张单图拉取
      itemsMap = null;
    }

    const fallbackEntries = [];
    for (const entry of batch) {
      const hit = itemsMap && itemsMap[entry.name];
      if (hit && hit.base64) {
        try {
          const localPath = await writeSceneryFile(entry.name, hit.base64, hit.ext || 'jpg');
          entry.resolve(localPath);
          continue;
        } catch (_) {}
      }
      fallbackEntries.push(entry);
    }

    for (const entry of fallbackEntries) {
      runLimited(() => downloadScenerySingle(entry.s, entry.name))
        .then(entry.resolve, entry.reject);
    }
  }).catch(err => {
    batch.forEach(entry => entry.reject(err));
  });
}

// 主包仅内置高频轻量图（32 张风景封面、14 张用户头像、16 张搭子图），保持主包 < 2MB 且零跨分包引用；
// 其余校园演示大图统一走云端微批 + 本地磁盘永久缓存。
function displayUrl(url, env, memoryPage = false) {
  if (typeof url !== 'string') return url;
  const cover = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?\/uploads\/scenery\/(szu-(?:yh-(?:0[1-9]|1[0-8])|lh-(?:0[1-9]|1[0-4])))\.(?:webp|jpg)(?:[?#].*)?$/i.exec(url);
  if (cover && env && env.mode === 'cloud') return '/assets/scenery/' + cover[1].toLowerCase() + '.jpg';
  if (cover && memoryPage) return '/modules/memory/covers/' + cover[1].toLowerCase() + '.jpg';
  if (!env) return url;
  if (env.mode === 'cloud') {
    const avatar = /^(?:https?:\/\/[^/]+)?\/uploads\/scenery\/(avatar-[\w-]+)\.(?:webp|jpg)$/i.exec(url);
    if (avatar) return '/assets/demo/' + avatar[1] + '.jpg';
    const socialDemo = /^(?:https?:\/\/[^/]+)?\/uploads\/scenery\/(buddy-photo-[\w-]+)\.(?:webp|jpg)$/i.exec(url);
    if (socialDemo) return '/modules/social/demo/' + socialDemo[1] + '.jpg';
    const sceneryMatch = sceneryDemoRef.exec(url);
    if (sceneryMatch) return '/uploads/scenery/' + sceneryMatch[1];
    return url;
  }
  if (/^\/(?:uploads\/|api\/files\/)/.test(url) && /^https?:\/\//.test(env.apiBaseUrl || '')) {
    return env.apiBaseUrl.replace(/\/api\/?$/, '').replace(/\/$/, '') + url;
  }
  return url;
}

function resolve(url, preview = false, servicesOverride = null) {
  const app = typeof getApp === 'function' && getApp();
  const services = servicesOverride || (app && app.globalData && app.globalData.services);
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  const page = pages[pages.length - 1];
  const mapped = displayUrl(url, services && services.env, !!page && String(page.route).startsWith('modules/memory/'));

  if (!services || !services.env || services.env.mode !== 'cloud') {
    return Promise.resolve(mapped);
  }

  // 1. 公开校园演示图（未内置进主包的 szu-real / spot-inner / demo-photo / postcard-art 等）
  const sceneryMatch = sceneryDemoRef.exec(mapped);
  if (sceneryMatch) {
    const name = sceneryMatch[1];
    if (!sceneryFiles.has(name)) {
      const cached = findCachedSceneryFile(name);
      if (cached) {
        sceneryFiles.set(name, Promise.resolve(cached));
      } else {
        const job = scheduleSceneryBatch(services, name).catch(e => {
          if (sceneryFiles.get(name) === job) sceneryFiles.delete(name);
          throw e;
        });
        sceneryFiles.set(name, job);
      }
    }
    return sceneryFiles.get(name);
  }

  // 2. 用户私有上传图（/api/files/images|assets/...）：限并发防打爆云托管单实例
  const match = ref.exec(mapped);
  if (!match) return Promise.resolve(mapped);
  let cacheKey = mapped;
  if (preview === true) cacheKey += '#feed-preview';
  if (!services.auth.isAuthenticated()) return Promise.reject(Error('请先登录'));
  if (!files.has(cacheKey)) {
    const gen = epoch;
    const job = runLimited(() => download(services, match, gen, preview === true)).catch(e => {
      if (files.get(cacheKey) === job) files.delete(cacheKey);
      throw e;
    });
    files.set(cacheKey, job);
    if (files.size > PRIVATE_CACHE_LIMIT) {
      const key = files.keys().next().value;
      files.get(key).then(filePath => {
        const env = getFsAndRoot();
        if (env) env.fs.unlink({ filePath, fail() {} });
      }).catch(() => {});
      files.delete(key);
    }
  }
  return files.get(cacheKey);
}

function invalidate(url, preview = false) {
  if (typeof url !== 'string' || !url) return;
  const sceneryMatch = sceneryDemoRef.exec(url);
  if (sceneryMatch) {
    const name = sceneryMatch[1];
    sceneryFiles.delete(name);
    const env = getFsAndRoot();
    if (env) {
      const { list } = sceneryDiskCandidates(name);
      for (const fn of list) {
        env.fs.unlink({ filePath: env.root + '/' + fn, fail() {} });
      }
    }
    return;
  }
  const cacheKey = preview === true ? url + '#feed-preview' : url;
  const existing = files.get(cacheKey);
  files.delete(cacheKey);
  if (existing) {
    existing.then(filePath => {
      const env = getFsAndRoot();
      if (env && filePath) env.fs.unlink({ filePath, fail() {} });
    }).catch(() => {});
  }
}

function resolveFastForPreview(url) {
  // 优先复用当前页已经下载到本地的缓存（包含列表 preview=true 缓存），实现点击 0ms 秒开
  const app = typeof getApp === 'function' && getApp();
  const services = app && app.globalData && app.globalData.services;
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  const page = pages[pages.length - 1];
  const mapped = displayUrl(url, services && services.env, !!page && String(page.route).startsWith('modules/memory/'));
  if (files.has(mapped)) return files.get(mapped);
  if (files.has(mapped + '#feed-preview')) return files.get(mapped + '#feed-preview');
  return resolve(url, false);
}

function preview(options) {
  const list = Array.isArray(options && options.urls) ? options.urls.filter(Boolean) : [];
  if (!list.length) return Promise.resolve();
  if (!list.some(u => ref.test(u) || /^\/uploads\//.test(u))) return wx.previewImage(options);
  const currentIdx = Math.max(0, list.indexOf(options.current));
  const currentUrl = list[currentIdx] || list[0];

  // 先确保用户点击的那一张图立刻就绪；其余同组图最多等待 600ms，绝不因等待整组 9 图而卡死弹窗
  const jobs = list.map(u => resolveFastForPreview(u).catch(() => ''));
  const currentJob = jobs[currentIdx];

  return currentJob.then(currentLocal => {
    if (!currentLocal) throw Error('当前图片加载失败');
    if (list.length === 1) {
      return wx.previewImage({ urls: [currentLocal], current: currentLocal });
    }
    const boundedSiblings = jobs.map((job, idx) => idx === currentIdx
      ? Promise.resolve(currentLocal)
      : Promise.race([job, new Promise(r => setTimeout(() => r(''), PREVIEW_SIBLING_BUDGET_MS))])
    );
    return Promise.all(boundedSiblings).then(resolved => {
      const ready = resolved.filter(Boolean);
      const urls = ready.length ? ready : [currentLocal];
      return wx.previewImage({ urls, current: currentLocal });
    });
  }).catch(() => wx.showToast({ title: '图片暂不可用，请刷新重试', icon: 'none' }));
}

module.exports = { encode, clear, resolve, invalidate, preview, displayUrl };
