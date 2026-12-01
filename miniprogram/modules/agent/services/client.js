// 「拾光助手」Agent 接口客户端。
// 原则：polish 与 chat 均为只读建议/检索接口，绝不自动写入业务数据；
// 只有用户显式点击确认后，才调用 confirmCreateStory / confirmFollowUser 写入对应业务接口。

const model = require('./agent-model');

let config = null;

function createError(message, code) {
  const err = new Error(message || '拾光助手暂不可用，请稍后重试');
  err.code = code ?? 'AGENT_ERROR';
  return err;
}

function configure(options = {}) {
  if (!options || typeof options.request !== 'function') {
    throw createError('请为拾光助手配置统一请求适配器', 'NOT_CONFIGURED');
  }
  config = Object.assign({}, options);
  return config;
}

function settings() {
  if (!config) {
    throw createError('拾光助手尚未完成宿主初始化', 'NOT_CONFIGURED');
  }
  return config;
}

function apiRequest(path, method, data, timeout = 30000) {
  const current = settings();
  return current.request({ path, method, data, authRequired: true, timeout });
}

function polish(draft = {}) {
  const title = model.cleanText(draft.title);
  const content = model.cleanText(draft.content);
  if (!title && !content) {
    return Promise.reject(createError('请先写一点标题或正文草稿，再让拾光助手润色', 40001));
  }
  const payload = {
    title,
    content,
    mood: model.cleanText(draft.mood),
    campusLocation: model.cleanText(draft.campusLocation),
    tagIds: Array.isArray(draft.tagIds) ? draft.tagIds.map(String) : []
  };
  return apiRequest('/agent/polish', 'POST', payload)
    .then((res) => model.normalizePolishResult(res, payload));
}

function chat(message, history = []) {
  const cleanMessage = model.cleanText(message);
  if (!cleanMessage) {
    return Promise.reject(createError('请输入想对拾光助手说的话', 40001));
  }
  const cleanHistory = Array.isArray(history)
    ? history.slice(-6).map((item) => ({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: model.cleanText(item.content)
    })).filter((item) => item.content)
    : [];

  return apiRequest('/agent/chat', 'POST', {
    message: cleanMessage,
    history: cleanHistory
  }).then((res) => model.normalizeChatResponse(res));
}

// 显式确认后才调用真实故事集创建接口
function confirmCreateStory(draft = {}) {
  const title = model.cleanText(draft.title);
  if (!title || title.length > 100) {
    return Promise.reject(createError('故事集标题需为 1 到 100 字', 40001));
  }
  const postIds = (Array.isArray(draft.postIds) ? draft.postIds : [])
    .map((id) => model.parseId(id))
    .filter(Boolean);

  const payload = {
    title,
    description: model.cleanText(draft.description),
    visibility: draft.visibility || 'PRIVATE',
    postIds
  };
  return apiRequest('/stories', 'POST', payload, 15000).then((res) => ({
    id: model.parseId(res && (res.id ?? res.storyId)),
    title: model.cleanText(res && res.title) || title
  }));
}

// 显式确认后才调用真实关注接口
function confirmFollowUser(userId) {
  const uid = model.parseId(userId);
  if (!uid) {
    return Promise.reject(createError('用户 ID 无效', 'INVALID_ID'));
  }
  return apiRequest(`/users/${uid}/follow`, 'POST', {}, 15000);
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

function openUserProfile(id) {
  const current = settings();
  if (typeof current.openUserProfile === 'function') return current.openUserProfile(id);
  return Promise.resolve(false);
}

module.exports = {
  configure,
  polish,
  chat,
  confirmCreateStory,
  confirmFollowUser,
  openPost,
  openStoryDetail,
  openUserProfile
};
