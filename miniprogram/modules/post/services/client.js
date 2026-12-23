// 江可妮：印记前端模块接口客户端。
// 宿主在 App.onLaunch 调用 configure 注入 API 地址、登录令牌与路由适配器。
// 本模块不保存令牌，不内置演示账号或假数据。

var model = require('./post-model');
var week2 = require('./week2-model');

var config = null;

function configure(options) {
  if (!options || (!/^https?:\/\//.test(options.baseUrl || '') && !(options.baseUrl === '/api' && typeof options.request === 'function')) || typeof options.getToken !== 'function') {
    throw model.failure('请配置 API 基础地址和登录令牌获取方法', 'NOT_CONFIGURED');
  }
  config = {};
  for (var key in options) {
    if (Object.prototype.hasOwnProperty.call(options, key)) config[key] = options[key];
  }
  config.baseUrl = options.baseUrl.replace(/\/$/, '');
  return config;
}

function settings() {
  if (!config) throw model.failure('印记模块尚未配置，请联系集成负责人', 'NOT_CONFIGURED');
  return config;
}

function requireToken(current, action) {
  var token = current.getToken();
  if (!token) {
    if (current.onUnauthorized) current.onUnauthorized();
    throw model.failure('请先登录后再' + action, 40101);
  }
  return token;
}

function request(path, method, data) {
  return Promise.resolve().then(function () {
    var current = settings();
    var token = requireToken(current, '操作');
    return new Promise(function (resolve, reject) {
      (current.request || wx.request)({
        url: current.baseUrl + path,
        method: method,
        data: data,
        timeout: 15000,
        header: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        success: function (res) {
          var body = res.data;
          if (res.statusCode === 401) {
            if (current.onUnauthorized) current.onUnauthorized();
            reject(model.failure('登录已失效，请重新登录', 40101));
          } else if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
            resolve(body.data);
          } else {
            reject(model.failure((body && body.message) || '请求失败，请稍后重试', body && body.code));
          }
        },
        fail: function () { reject(model.failure('网络连接失败，请检查网络后重试', 'NETWORK')); }
      });
    });
  });
}

function parseResponse(res) {
  var body = null;
  try {
    body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  } catch (error) {
    body = null;
  }
  return body;
}

function uploadImage(filePath) {
  return Promise.resolve().then(function () {
    var current = settings();
    var token = requireToken(current, '上传图片');
    var path = model.text(filePath);
    if (!path) throw model.failure('请先选择一张图片', 40001);
    return new Promise(function (resolve, reject) {
      (current.upload || wx.uploadFile)({
        url: current.baseUrl + '/files/images',
        filePath: path,
        name: current.uploadField || 'file',
        formData: { purpose: 'POST' },
        timeout: 60000,
        header: { Authorization: 'Bearer ' + token },
        success: function (res) {
          var body = parseResponse(res);
          if (res.statusCode === 401) {
            if (current.onUnauthorized) current.onUnauthorized();
            reject(model.failure('登录已失效，请重新登录', 40101));
          } else if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
            var url = model.extractUploadedUrl(body.data);
            if (!url) reject(model.failure('上传成功但未取得图片地址，请重试', 'UPLOAD_NO_URL'));
            else resolve(url);
          } else {
            reject(model.failure((body && body.message) || '图片上传失败，请稍后重试', body && body.code));
          }
        },
        fail: function () { reject(model.failure('图片上传失败，请检查网络后重试', 'NETWORK')); }
      });
    });
  });
}

function listPosts(query) {
  var source = query || {};
  var pageQuery = model.buildPageQuery(source.page, source.pageSize);
  return request('/posts', 'GET', pageQuery).then(function (result) {
    return model.normalizePage(result, pageQuery.page, pageQuery.pageSize);
  });
}

// 第二周：五栏首页流。tab 由模型归一，未知值回落 latest。
function listFeed(query) {
  var source = query || {};
  var pageQuery = week2.buildFeedQuery(source.tab, source.page, source.pageSize);
  return request('/posts', 'GET', pageQuery).then(function (result) {
    var page = model.normalizePage(result, pageQuery.page, pageQuery.pageSize);
    page.items = (result.items || []).map(function (item) { return week2.normalizePost(item) || item; });
    return page;
  });
}

function loadResonances() {
  return request('/social/resonances', 'GET').then(function (result) {
    return week2.normalizeResonances(result);
  });
}

function getPostV2(id) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    return request('/posts/' + postId, 'GET').then(function (result) {
      var post = week2.normalizePost(result);
      if (!post || !post.id) throw model.failure('印记数据异常，请稍后重试', 'INVALID_POST');
      return post;
    });
  });
}

function updatePost(id, payload) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    return request('/posts/' + postId, 'PUT', payload).then(function (result) {
      var post = week2.normalizePost(result);
      if (!post || !post.id) throw model.failure('保存成功但返回数据异常，请刷新确认', 'INVALID_POST');
      return post;
    });
  });
}

function deletePost(id) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    return request('/posts/' + postId, 'DELETE').then(function () { return true; });
  });
}

function ratePost(id, value) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    var score = week2.rating(value);
    return request('/posts/' + postId + '/rating', 'PUT', { score: score });
  });
}

function toggleReaction(id, type, active) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    var reaction = week2.reactionType(type);
    var method = active ? 'DELETE' : 'POST';
    var path = '/posts/' + postId + '/reactions';
    // 后端从 URL query 读取回响类型；DELETE 请求体不被解析，取消时把 type 放进 URL。
    if (method === 'DELETE') path += '?type=' + encodeURIComponent(reaction);
    return request(path, method, method === 'DELETE' ? undefined : { type: reaction });
  });
}

function submitReport(targetType, targetId, reason) {
  var payload = week2.report(targetType, targetId, reason);
  return request('/reports', 'POST', payload);
}

function uploadMedia(filePath, kind) {
  var type = week2.mediaType(kind);
  return Promise.resolve().then(function () {
    var current = settings();
    var token = requireToken(current, '上传媒体');
    var path = model.text(filePath);
    if (!path) throw model.failure('请先选择要上传的文件', 40001);
    var url = type === 'VIDEO' ? '/files/videos' : '/files/images';
    var field = type === 'VIDEO' ? (current.videoField || 'file') : (current.uploadField || 'file');
    return new Promise(function (resolve, reject) {
      (current.upload || wx.uploadFile)({
        url: current.baseUrl + url,
        filePath: path,
        name: field,
        formData: { purpose: 'POST' },
        timeout: 120000,
        header: { Authorization: 'Bearer ' + token },
        success: function (res) {
          var body = parseResponse(res);
          if (res.statusCode === 401) {
            if (current.onUnauthorized) current.onUnauthorized();
            reject(model.failure('登录已失效，请重新登录', 40101));
          } else if (res.statusCode >= 200 && res.statusCode < 300 && body && body.code === 0) {
            var uploaded = model.extractUploadedUrl(body.data);
            if (!uploaded) reject(model.failure('上传成功但未取得文件地址，请重试', 'UPLOAD_NO_URL'));
            else resolve({ path: path, type: type, url: uploaded });
          } else {
            reject(model.failure((body && body.message) || '文件上传失败，请稍后重试', body && body.code));
          }
        },
        fail: function () { reject(model.failure('文件上传失败，请检查网络后重试', 'NETWORK')); }
      });
    });
  });
}

function getPost(id) {
  return Promise.resolve().then(function () {
    var postId = model.parseId(id);
    return request('/posts/' + postId, 'GET').then(function (result) {
      var post = model.normalizePost(result);
      if (!post || !post.id) throw model.failure('印记数据异常，请稍后重试', 'INVALID_POST');
      return post;
    });
  });
}

function createPost(payload) {
  return request('/posts', 'POST', payload).then(function (result) {
    var post = week2.normalizePost(result);
    if (post) post.locked = result.locked === true;
    if (!post || !post.id) throw model.failure('发布成功但返回数据异常，请刷新列表确认', 'INVALID_POST');
    // 第三周：首次点亮风物时后端回传 newlyUnlockedStamp（兼容 newlyUnlockedSpot），透传给发布页弹庆祝窗。
    post.newlyUnlockedStamp = week2.unlockedStampFromResult(result);
    return post;
  });
}

// 第三周：转发印记到聊天。后端 POST_CARD 只存 refPostId，content 必须为空串。
function listShareConversations() {
  return request('/chats/conversations', 'GET', { page: 1, pageSize: 30 }).then(function (result) {
    var list = Array.isArray(result)
      ? result
      : (result && Array.isArray(result.items) ? result.items : []);
    return list.map(function (item) {
      var id = model.text(item && (item.id || item.conversationId));
      var peer = item && item.peer ? item.peer : {};
      var title = item && item.type === 'DIRECT' && peer.nickname
        ? model.text(peer.nickname)
        : model.text(item && (item.name || item.title || peer.nickname)) || '聊天会话';
      return {
        id: /^[1-9]\d*$/.test(id) ? id : '',
        title: title,
        type: model.text(item && item.type).toUpperCase() || 'DIRECT'
      };
    }).filter(function (item) { return item.id; });
  }).catch(function () { return []; });
}

function sharePostToConversation(conversationId, postId) {
  var cid = model.parseId(conversationId);
  var pid = model.parseId(postId);
  if (!cid || !pid) throw model.failure('会话或印记 ID 无效', 'INVALID_ID');
  return request('/chats/conversations/' + cid + '/messages', 'POST', {
    messageType: 'POST_CARD',
    content: '',
    refPostId: pid
  });
}

// 第三周：风物点位列表。优先复用宿主 scenery 服务（已适配 BIGINT/资产 URL），
// 否则按手册契约直连 /scenery/spots；失败时回落空列表，不阻断发布主流程。
function listScenerySpots(query) {
  var current = settings();
  if (typeof current.listScenerySpots === 'function') {
    return Promise.resolve().then(function () { return current.listScenerySpots(query || {}); });
  }
  if (typeof current.sceneryListSpots === 'function') {
    return Promise.resolve().then(function () { return current.sceneryListSpots(query || {}); });
  }
  var params = {};
  var source = query || {};
  if (source.campus) params.campus = String(source.campus).toUpperCase();
  return request('/scenery/spots', 'GET', params).then(function (result) {
    var list = Array.isArray(result) ? result
      : (result && Array.isArray(result.items) ? result.items : []);
    return list.map(function (item) {
      var id = model.text(item && (item.id || item.spotId));
      return {
        id: /^[1-9]\d*$/.test(id) ? id : '',
        name: model.text(item && item.name) || '深大风物',
        campus: model.text(item && item.campus).toUpperCase() || 'YUEHAI',
        stampLabel: model.text(item && (item.stampLabel || item.stamp_label)) || '荔园'
      };
    }).filter(function (item) { return item.id; });
  }).catch(function () { return []; });
}

function loadOptions(adapterName) {
  return Promise.resolve().then(function () {
    var current = settings();
    var adapter = current[adapterName];
    if (typeof adapter !== 'function') return [];
    return Promise.resolve().then(adapter).then(function (value) {
      return model.normalizeOptions(value);
    });
  });
}

function loadConfig() {
  return Promise.all([
    loadOptions('loadTags'),
    loadOptions('loadMoods'),
    loadOptions('loadLocations')
  ]).then(function (all) {
    return { tags: all[0], moods: all[1], locations: all[2] };
  });
}

// 第二周：圈子选项。后端未就绪时返回空数组，不影响发布主流程。
function loadCircles() {
  return request('/circles', 'GET', { pageSize: 50 }).then(function (result) {
    var source = result && Array.isArray(result.items) ? result.items : (Array.isArray(result) ? result : []);
    return source.map(function (item) {
      var id = model.text(item && item.id);
      return {
        value: /^[1-9]\d*$/.test(id) ? id : '',
        label: model.text(item && (item.name || item.title))
      };
    }).filter(function (item) { return item.value && item.label; });
  }).catch(function () { return []; });
}

// 第二周：拾光助手润色。仅返回建议，由用户确认后回填，不自动写库。
function polish(draft) {
  return request('/agent/polish', 'POST', draft);
}

function navigate(url, mode) {
  var method = mode === 'reLaunch' ? 'reLaunch' : 'navigateTo';
  return new Promise(function (resolve) {
    wx[method]({
      url: url,
      fail: function () {
        wx.showToast({ title: '目标页面尚未注册，请联系集成负责人', icon: 'none' });
        resolve(false);
      },
      success: function () { resolve(true); }
    });
  });
}

function openDetail(id) {
  var postId = model.parseId(id);
  var current = settings();
  if (typeof current.openPost === 'function') {
    return Promise.resolve().then(function () { return current.openPost(postId); });
  }
  return navigate('/modules/post/pages/detail/index?id=' + postId);
}

function openHome() {
  var current = settings();
  if (typeof current.openHome === 'function') {
    return Promise.resolve().then(function () { return current.openHome(); });
  }
  return navigate('/modules/post/pages/home/index', 'reLaunch');
}

function openPublish() {
  var current = settings();
  if (typeof current.openPublish === 'function') {
    return Promise.resolve().then(function () { return current.openPublish(); });
  }
  return navigate('/modules/post/pages/publish/index');
}

function openSearch() {
  var current = settings();
  if (typeof current.openSearch === 'function') {
    return Promise.resolve().then(function () { return current.openSearch(); });
  }
  return navigate('/modules/search-comment/pages/search/index');
}

// 旧共振卡片缺少完整分组信息时，按已有条件打开搜索页。
function openSearchWith(filters) {
  var query = [];
  var source = filters || {};
  ['campusLocation', 'eventStartDate', 'eventEndDate', 'keyword'].forEach(function (key) {
    var value = model.text(source[key]);
    if (value) query.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
  });
  var url = '/modules/search-comment/pages/search/index';
  if (query.length) url += '?' + query.join('&');
  var current = settings();
  if (typeof current.openSearchWith === 'function') {
    return Promise.resolve().then(function () { return current.openSearchWith(source); });
  }
  return navigate(url);
}

function openAgentChat() {
  var current = settings();
  if (typeof current.openAgentChat === 'function') {
    return Promise.resolve().then(function () { return current.openAgentChat(); });
  }
  return navigate('/modules/agent/pages/chat/index');
}

function openCapsules() { return navigate('/modules/memory/pages/capsules/index'); }

module.exports = {
  openCapsules: openCapsules,
  configure: configure,
  request: request,
  uploadImage: uploadImage,
  listPosts: listPosts,
  getPost: getPost,
  createPost: createPost,
  loadConfig: loadConfig,
  openDetail: openDetail,
  openHome: openHome,
  openPublish: openPublish,
  openSearch: openSearch,
  openSearchWith: openSearchWith,
  openAgentChat: openAgentChat,
  // 第二周新增接口
  listFeed: listFeed,
  loadResonances: loadResonances,
  getPostV2: getPostV2,
  updatePost: updatePost,
  deletePost: deletePost,
  ratePost: ratePost,
  toggleReaction: toggleReaction,
  submitReport: submitReport,
  uploadMedia: uploadMedia,
  loadCircles: loadCircles,
  polish: polish,
  listScenerySpots: listScenerySpots,
  openScenerySpot: function (id) {
    var current = settings();
    if (typeof current.openScenerySpot === 'function') {
      return Promise.resolve().then(function () { return current.openScenerySpot(id); });
    }
    return navigate('/modules/scenery/pages/spot-detail/index?spotId=' + model.parseId(id));
  },
  listShareConversations: listShareConversations,
  sharePostToConversation: sharePostToConversation
};
