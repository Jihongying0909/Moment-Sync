// 统一路由表与导航器（V2 四栏 TabBar + 个人记忆馆 + 拾光助手 + 社交/消息扩展路由）。
// 自动区分 TabBar 页面与普通页面栈，处理登录后原路径回跳。

const ROUTES = Object.freeze({
  // 底部四栏 Tab 页
  HOME: '/modules/post/pages/home/index',
  SOCIAL: '/modules/social/pages/hub/index',
  CHAT: '/modules/chat/pages/inbox/index',
  PROFILE: '/pages/profile/index',

  // 核心印记、搜索与账号页
  PUBLISH: '/modules/post/pages/publish/index',
  DETAIL: '/modules/post/pages/detail/index',
  SEARCH: '/modules/search-comment/pages/search/index',
  LOGIN: '/pages/login/index',

  // 个人记忆馆四件套（段晨鸣）
  TIMELINE: '/modules/memory/pages/timeline/index',
  STORIES: '/modules/memory/pages/stories/index',
  STORY_DETAIL: '/modules/memory/pages/story-detail/index',
  STORY_EDITOR: '/modules/memory/pages/story-editor/index',
  CAPSULES: '/modules/memory/pages/capsules/index',
  ANNUAL_REPORT: '/modules/memory/pages/annual-report/index',

  // 拾光助手 Agent（段晨鸣）
  AGENT_CHAT: '/modules/agent/pages/chat/index',

  // 第三周：校园风物集章册 × 实拍明信片工坊（分包 modules/scenery）
  SCENERY_ALBUM: '/modules/scenery/pages/album/index',
  SCENERY_SPOT_DETAIL: '/modules/scenery/pages/spot-detail/index',
  SCENERY_POSTCARD: '/modules/scenery/pages/postcard/index',

  // 预留扩展页路由约定（供江可妮、郑凯柔、吉虹颖接入，对应页面建成后再注册进 app.json）
  USER_PROFILE: '/pages/user-profile/index',
  CIRCLE_DETAIL: '/modules/social/pages/circle-detail/index',
  TOPIC_DETAIL: '/modules/social/pages/topic-detail/index',
  CIRCLE_EDITOR: '/modules/social/pages/circle-editor/index',
  BUDDY_DETAIL: '/modules/social/pages/buddy-detail/index',
  BUDDY_EDITOR: '/modules/social/pages/buddy-editor/index',
  DUAL_TIMELINE: '/modules/social/pages/dual-timeline/index',
  CHAT_ROOM: '/modules/chat/pages/room/index',
  CHAT_SETTINGS: '/modules/chat/pages/settings/index',
  GROUP_CREATE: '/modules/chat/pages/group-create/index'
});

const TAB_PATHS = new Set([ROUTES.HOME, ROUTES.SOCIAL, ROUTES.CHAT, ROUTES.PROFILE]);

function stripQuery(url) {
  return String(url || '').split('?')[0];
}

function isTabPath(url) {
  return TAB_PATHS.has(stripQuery(url));
}

function isValidEntityId(id) {
  const text = String(id ?? '').trim();
  return /^[1-9]\d*$/.test(text) ? text : '';
}

function serializeQuery(options = {}) {
  const pairs = [];
  for (const [key, rawValue] of Object.entries(options || {})) {
    if (rawValue === undefined || rawValue === null || rawValue === '') continue;
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(rawValue))}`);
  }
  return pairs.length ? `?${pairs.join('&')}` : '';
}

function createRouter(deps = {}) {
  const getWx = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);
  const getPages = () => {
    if (typeof deps.getCurrentPages === 'function') return deps.getCurrentPages();
    if (typeof getCurrentPages === 'function') return getCurrentPages();
    return [];
  };

  function currentPageUrl() {
    const pages = getPages();
    const top = Array.isArray(pages) && pages.length ? pages[pages.length - 1] : null;
    if (!top || !top.route) return '';
    const route = top.route.startsWith('/') ? top.route : `/${top.route}`;
    return `${route}${serializeQuery(top.options)}`;
  }

  function callWxNav(method, url) {
    const api = getWx();
    if (!api || typeof api[method] !== 'function') {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      api[method]({
        url,
        success: () => resolve(true),
        fail: () => resolve(false)
      });
    });
  }

  function openTab(route, options = {}) {
    if (options.relaunch) {
      return callWxNav('reLaunch', route);
    }
    return callWxNav('switchTab', route).then((ok) => (
      ok ? true : callWxNav('reLaunch', route)
    ));
  }

  function openHome(options = {}) {
    return openTab(ROUTES.HOME, options);
  }

  function openSocial(options = {}) {
    return openTab(ROUTES.SOCIAL, options);
  }

  function openChat(options = {}) {
    return openTab(ROUTES.CHAT, options);
  }

  function openProfile() {
    return callWxNav('switchTab', ROUTES.PROFILE).then((ok) => (
      ok ? true : callWxNav('navigateTo', ROUTES.PROFILE)
    ));
  }

  function openPublish(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.PUBLISH}${serializeQuery(query)}`);
  }

  function openSearch(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.SEARCH}${serializeQuery(query)}`);
  }

  function openDetail(id) {
    const postId = isValidEntityId(id);
    if (!postId) {
      const error = new Error('印记 ID 无效');
      error.code = 'INVALID_ID';
      return Promise.reject(error);
    }
    return callWxNav('navigateTo', `${ROUTES.DETAIL}?id=${encodeURIComponent(postId)}`);
  }

  function openTimeline(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.TIMELINE}${serializeQuery(query)}`);
  }

  function openStories() {
    return callWxNav('navigateTo', ROUTES.STORIES);
  }

  function openStoryDetail(id) {
    const storyId = isValidEntityId(id);
    if (!storyId) {
      const error = new Error('故事集 ID 无效');
      error.code = 'INVALID_ID';
      return Promise.reject(error);
    }
    return callWxNav('navigateTo', `${ROUTES.STORY_DETAIL}?id=${encodeURIComponent(storyId)}`);
  }

  function openStoryEditor(id) {
    if (id !== undefined && id !== null && id !== '') {
      const storyId = isValidEntityId(id);
      if (!storyId) {
        const error = new Error('故事集 ID 无效');
        error.code = 'INVALID_ID';
        return Promise.reject(error);
      }
      return callWxNav('navigateTo', `${ROUTES.STORY_EDITOR}?id=${encodeURIComponent(storyId)}`);
    }
    return callWxNav('navigateTo', ROUTES.STORY_EDITOR);
  }

  function openCapsules() {
    return callWxNav('navigateTo', ROUTES.CAPSULES);
  }

  function openAnnualReport(year) {
    const query = year ? { year: String(year) } : {};
    return callWxNav('navigateTo', `${ROUTES.ANNUAL_REPORT}${serializeQuery(query)}`);
  }

  function openAgentChat(prompt) {
    const query = prompt ? { prompt: String(prompt) } : {};
    return callWxNav('navigateTo', `${ROUTES.AGENT_CHAT}${serializeQuery(query)}`);
  }

  function openSceneryAlbum(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.SCENERY_ALBUM}${serializeQuery(query)}`);
  }

  function openScenerySpot(spotId) {
    const id = isValidEntityId(spotId);
    if (!id) {
      const error = new Error('风物点位 ID 无效');
      error.code = 'INVALID_ID';
      return Promise.reject(error);
    }
    return callWxNav('navigateTo', `${ROUTES.SCENERY_SPOT_DETAIL}?spotId=${encodeURIComponent(id)}`);
  }

  function openSceneryPostcard(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.SCENERY_POSTCARD}${serializeQuery(query)}`);
  }

  function openUserProfile(id) {
    const userId = isValidEntityId(id);
    if (!userId) {
      const error = new Error('用户 ID 无效');
      error.code = 'INVALID_ID';
      return Promise.reject(error);
    }
    return callWxNav('navigateTo', `${ROUTES.USER_PROFILE}?id=${encodeURIComponent(userId)}`).then((ok) => {
      if (!ok) {
        const api = getWx();
        if (api && typeof api.showToast === 'function') {
          api.showToast({ title: '无法打开他人主页', icon: 'none' });
        }
      }
      return ok;
    });
  }

  function openCircleDetail(id) {
    const value = isValidEntityId(id); if (!value) return Promise.reject(new Error('圈子 ID 无效'));
    return callWxNav('navigateTo', `${ROUTES.CIRCLE_DETAIL}?id=${encodeURIComponent(value)}`);
  }
  function openCircleEditor(id) {
    const query = id ? `?id=${encodeURIComponent(isValidEntityId(id))}` : '';
    return callWxNav('navigateTo', `${ROUTES.CIRCLE_EDITOR}${query}`);
  }
  function openTopicDetail(id) {
    const value = isValidEntityId(id); if (!value) return Promise.reject(new Error('话题 ID 无效'));
    return callWxNav('navigateTo', `${ROUTES.TOPIC_DETAIL}?id=${encodeURIComponent(value)}`);
  }
  function openBuddyDetail(id) {
    const value = isValidEntityId(id); if (!value) return Promise.reject(new Error('搭子 ID 无效'));
    return callWxNav('navigateTo', `${ROUTES.BUDDY_DETAIL}?id=${encodeURIComponent(value)}`);
  }
  function openBuddyEditor(query = {}) {
    return callWxNav('navigateTo', `${ROUTES.BUDDY_EDITOR}${serializeQuery(query)}`);
  }
  function openDualTimeline(userId, friend = false) {
    const value = isValidEntityId(userId); if (!value) return Promise.reject(new Error('用户 ID 无效'));
    return callWxNav('navigateTo', `${ROUTES.DUAL_TIMELINE}?userId=${encodeURIComponent(value)}${friend?'&friend=1':''}`);
  }

  function openChatRoom(id, meta = {}) {
    const value = isValidEntityId(id);
    if (!value) return Promise.reject(new Error('会话 ID 无效'));
    const params = [`id=${value}`];
    if (meta.type) params.push(`type=${encodeURIComponent(meta.type)}`);
    if (meta.name) params.push(`name=${encodeURIComponent(meta.name)}`);
    if (meta.ownerId) params.push(`ownerId=${encodeURIComponent(meta.ownerId)}`);
    if (meta.peerName) params.push(`peerName=${encodeURIComponent(meta.peerName)}`);
    return callWxNav('navigateTo', `${ROUTES.CHAT_ROOM}?${params.join('&')}`);
  }

  function openChatSettings(id, meta = {}) {
    const value = isValidEntityId(id);
    if (!value) return Promise.reject(new Error('会话 ID 无效'));
    let query = `id=${value}`;
    if (meta.name) query += `&name=${encodeURIComponent(meta.name)}`;
    if (meta.ownerId) query += `&ownerId=${encodeURIComponent(meta.ownerId)}`;
    return callWxNav('navigateTo', `${ROUTES.CHAT_SETTINGS}?${query}`);
  }

  function openGroupCreate() {
    return callWxNav('navigateTo', ROUTES.GROUP_CREATE);
  }

  function openLogin() {
    if (stripQuery(currentPageUrl()) === ROUTES.LOGIN) {
      return Promise.resolve(true);
    }
    return callWxNav('navigateTo', ROUTES.LOGIN);
  }

  function redirectAfterLogin(targetUrl) {
    const target = typeof targetUrl === 'string' && targetUrl.startsWith('/')
      ? targetUrl
      : ROUTES.HOME;
    if (stripQuery(target) === ROUTES.LOGIN) {
      return openHome({ relaunch: true });
    }
    if (isTabPath(target)) {
      // Tab 页使用 reLaunch 触发页面重新加载，确保拿到新登录态刷新首屏数据。
      return callWxNav('reLaunch', stripQuery(target));
    }
    return callWxNav('redirectTo', target).then((ok) => (
      ok ? true : openHome({ relaunch: true })
    ));
  }

  return {
    ROUTES,
    isTabPath,
    currentPageUrl,
    openHome,
    openSocial,
    openChat,
    openProfile,
    openPublish,
    openSearch,
    openDetail,
    openTimeline,
    openStories,
    openStoryDetail,
    openStoryEditor,
    openCapsules,
    openAnnualReport,
    openAgentChat,
    openSceneryAlbum,
    openScenerySpot,
    openSceneryPostcard,
    openUserProfile,
    openChatRoom,
    openChatSettings,
    openGroupCreate,
    openCircleDetail,
    openCircleEditor,
    openTopicDetail,
    openBuddyDetail,
    openBuddyEditor,
    openDualTimeline,
    openLogin,
    redirectAfterLogin
  };
}

const defaultRouter = createRouter();

module.exports = Object.assign({ createRouter, ROUTES, isTabPath, serializeQuery }, defaultRouter);
