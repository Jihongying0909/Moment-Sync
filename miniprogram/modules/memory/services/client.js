// 个人记忆馆接口客户端（四维时光轴 / 收藏回响 / 故事集与好友共建 / 时光胶囊 / 年度拾光报告）。
// 统一复用宿主注入的 http、auth、router 适配器，不内置任何演示账号或假数据。

const model = require('./memory-model');
const hostApp = require('../../../app');

let config = null;

function createError(message, code) {
  const err = new Error(message || '请求失败，请稍后重试');
  err.code = code ?? 'MEMORY_ERROR';
  return err;
}

function configure(options = {}) {
  if (!options || typeof options.request !== 'function') {
    throw createError('请为个人记忆馆模块配置统一请求适配器', 'NOT_CONFIGURED');
  }
  config = Object.assign({}, options);
  return config;
}

function settings() {
  if (config) return config;
  // 分包懒绑定：直接从主包宿主获取当前公共服务，避免主包反向 require 分包文件
  const host = hostApp && typeof hostApp.getServices === 'function' ? hostApp.getServices() : null;
  if (host && host.http && host.router && host.auth) {
    return {
      request: (opts) => host.http.request(opts),
      uploadImage: (filePath) => host.http.uploadImage(filePath, 'file', 'POST'),
      getUser: () => host.auth.getUser(),
      openPost: (id) => host.router.openDetail(id),
      openStoryDetail: (id) => host.router.openStoryDetail(id),
      openStoryEditor: (id) => host.router.openStoryEditor(id),
      openUserProfile: (id) => host.router.openUserProfile(id),
      openSceneryAlbum: (query) => host.router.openSceneryAlbum(query)
    };
  }
  throw createError('个人记忆馆模块尚未完成宿主初始化', 'NOT_CONFIGURED');
}

function apiRequest(path, method = 'GET', data) {
  const current = settings();
  return current.request({ path, method, data, authRequired: true });
}

function currentUserId() {
  const current = settings();
  const user = typeof current.getUser === 'function' ? current.getUser() : null;
  return user && user.id ? String(user.id) : '';
}

function getTimeline(query = {}) {
  const params = {};
  if(query.notebook)params.notebook="true";
  if (query.year) params.year = String(query.year);
  if (query.month) params.month = String(query.month);
  if (query.startDate) params.startDate = String(query.startDate);
  if (query.endDate) params.endDate = String(query.endDate);
  if (query.tagId) params.tagId = String(query.tagId);
  return apiRequest('/memories/timeline', 'GET', params).then(res=>{
    const data=model.normalizeTimeline(res);
    if(query.notebook&&!data.notebook&&Array.isArray(res.groups)){
      const posts=res.groups.reduce((all,g)=>all.concat(g.items||[]),[]);
      data.notebook=require('../../../utils/notebook').localStats(posts);
    }
    return data;
  });
}

function getFavorites(query = {}) {
  const params = {};
  if (query.reactionType) params.type = String(query.reactionType);
  if (query.page) params.page = query.page;
  if (query.pageSize) params.pageSize = query.pageSize;
  return apiRequest('/memories/favorites', 'GET', params).then((res) => model.normalizeFavorites(res));
}

function listCapsules(nowMs) {
  return apiRequest('/memories/capsules', 'GET').then((res) => model.normalizeCapsulesList(res, nowMs));
}

function getAnnualReport(year) {
  const params = year ? { year: String(year) } : {};
  return apiRequest('/memories/annual-report', 'GET', params).then((res) => model.normalizeAnnualReport(res, year));
}

function listStories(query = {}) {
  return apiRequest('/stories', 'GET', query).then((res) => {
    const rawList = Array.isArray(res)
      ? res
      : (res && Array.isArray(res.items) ? res.items : (res && Array.isArray(res.list) ? res.list : []));
    const meId = currentUserId();
    return rawList.map((item) => model.normalizeStory(item, meId)).filter(Boolean);
  });
}

function getStory(id) {
  const storyId = model.parseId(id);
  if (!storyId) return Promise.reject(createError('故事集 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${storyId}`, 'GET').then((res) => {
    const story = model.normalizeStory(res, currentUserId());
    if (!story || !story.id) throw createError('故事集数据异常', 'INVALID_STORY');
    return story;
  });
}

function createStory(draft) {
  return Promise.resolve()
    .then(() => model.validateStoryDraft(draft))
    .then((payload) => apiRequest('/stories', 'POST', payload))
    .then((res) => model.normalizeStory(res, currentUserId()));
}

function updateStory(id, draft) {
  const storyId = model.parseId(id);
  if (!storyId) return Promise.reject(createError('故事集 ID 无效', 'INVALID_ID'));
  return Promise.resolve()
    .then(() => model.validateStoryDraft(draft))
    .then((payload) => apiRequest(`/stories/${storyId}`, 'PUT', payload))
    .then((res) => model.normalizeStory(res, currentUserId()));
}

function deleteStory(id) {
  const storyId = model.parseId(id);
  if (!storyId) return Promise.reject(createError('故事集 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${storyId}`, 'DELETE');
}

function addCollaborator(storyId, userId, role = 'EDITOR') {
  const sid = model.parseId(storyId);
  const uid = model.parseId(userId);
  if (!sid || !uid) return Promise.reject(createError('故事集或好友 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${sid}/collaborators`, 'POST', { userId: uid, role });
}

function removeCollaborator(storyId, userId) {
  const sid = model.parseId(storyId);
  const uid = model.parseId(userId);
  if (!sid || !uid) return Promise.reject(createError('故事集或好友 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${sid}/collaborators`, 'DELETE', { userId: uid });
}

function addStoryPost(storyId, postId, sortOrder = 0) {
  const sid = model.parseId(storyId);
  const pid = model.parseId(postId);
  if (!sid || !pid) return Promise.reject(createError('故事集或印记 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${sid}/posts`, 'POST', { postId: pid, sortOrder });
}

function removeStoryPost(storyId, postId) {
  const sid = model.parseId(storyId);
  const pid = model.parseId(postId);
  if (!sid || !pid) return Promise.reject(createError('故事集或印记 ID 无效', 'INVALID_ID'));
  return apiRequest(`/stories/${sid}/posts`, 'DELETE', { postId: pid });
}

function listFriends() {
  return apiRequest('/friends', 'GET').then((res) => {
    const rawList = Array.isArray(res)
      ? res
      : (res && Array.isArray(res.items) ? res.items : (res && Array.isArray(res.list) ? res.list : []));
    return rawList.map((f) => {
      const id = model.parseId(f.friendId ?? f.friend_id ?? f.userId ?? f.user_id ?? f.id);
      if (!id) return null;
      const nickname = model.cleanText(f.nickname ?? f.username) || `好友 #${id}`;
      return {
        userId: id,
        nickname,
        avatarUrl: model.cleanText(f.avatarUrl ?? f.avatar_url),
        initial: nickname.slice(0, 1)
      };
    }).filter(Boolean);
  });
}

function listMyRecentPosts() {
  return apiRequest('/memories/timeline', 'GET').then((res) => {
    const tl = model.normalizeTimeline(res);
    const items = [];
    for (const group of tl.groups) {
      for (const post of group.items) items.push(post);
    }
    return items;
  });
}

function uploadCover(filePath) {
  const current = settings();
  if (typeof current.uploadImage !== 'function') {
    return Promise.reject(createError('图片上传服务尚未配置', 'NOT_CONFIGURED'));
  }
  return current.uploadImage(filePath);
}

function openPost(id) {
  const current = settings();
  if (typeof current.openPost === 'function') return current.openPost(id);
  return Promise.resolve(false);
}

function openStoryDetail(id) {
  const current = settings();
  if (typeof current.openStoryDetail === 'function') return current.openStoryDetail(id);
  return Promise.resolve(false);
}

function openStoryEditor(id) {
  const current = settings();
  if (typeof current.openStoryEditor === 'function') return current.openStoryEditor(id);
  return Promise.resolve(false);
}

function openUserProfile(id) {
  const current = settings();
  if (typeof current.openUserProfile === 'function') return current.openUserProfile(id);
  return Promise.resolve(false);
}

function openSceneryAlbum(query) {
  const current = settings();
  if (typeof current.openSceneryAlbum === 'function') return current.openSceneryAlbum(query);
  return Promise.resolve(false);
}

module.exports = {
  configure,
  getTimeline,
  getFavorites,
  listCapsules,
  getAnnualReport,
  listStories,
  getStory,
  createStory,
  updateStory,
  deleteStory,
  addCollaborator,
  removeCollaborator,
  addStoryPost,
  removeStoryPost,
  listFriends,
  listMyRecentPosts,
  uploadCover,
  openPost,
  openStoryDetail,
  openStoryEditor,
  openUserProfile,
  openSceneryAlbum
};
