// 同频广场 Tab 宿主入口（全面升级为图文并茂的四栏手账广场 + 六大结伴打卡场景看板）。
const { getServices } = require('../../../../app');
const social = require('../../services/client');

const SCENES = [
  { key: '', label: '全部场景' },
  { key: 'READING', label: '📖 阅读摘录', badge: '📖 阅读摘录', tone: 'reading' },
  { key: 'STUDY', label: '📚 自习备考', badge: '📚 自习备考', tone: 'study' },
  { key: 'SPORTS', label: '🏃 运动活力', badge: '🏃 运动活力', tone: 'sports' },
  { key: 'PHOTO', label: '📷 寻景手账', badge: '📷 寻景手账', tone: 'photo' },
  { key: 'SKILL', label: '💡 竞赛技能', badge: '💡 竞赛技能', tone: 'skill' },
  { key: 'LIFE', label: '🍵 生活习惯', badge: '🍵 生活习惯', tone: 'life' }
];

function sceneInfo(raw) {
  const s = String(raw || '').trim();
  const u = s.toUpperCase();
  let key = 'STUDY';
  if (u.includes('READ') || s.includes('阅读') || s.includes('读书') || s.includes('书摘')) key = 'READING';
  else if (u.includes('STUDY') || s.includes('自习') || s.includes('学习') || s.includes('考研') || s.includes('背词') || s.includes('期末')) key = 'STUDY';
  else if (u.includes('SPORT') || u.includes('RUN') || s.includes('运动') || s.includes('夜跑') || s.includes('跑步') || s.includes('球')) key = 'SPORTS';
  else if (u.includes('PHOTO') || s.includes('约拍') || s.includes('摄影') || s.includes('寻景') || s.includes('手账') || s.includes('速写')) key = 'PHOTO';
  else if (u.includes('SKILL') || u.includes('CODE') || s.includes('竞赛') || s.includes('算法') || s.includes('口语') || s.includes('大创') || s.includes('比赛')) key = 'SKILL';
  else if (u.includes('LIFE') || u.includes('FOOD') || u.includes('EVENT') || s.includes('生活') || s.includes('早起') || s.includes('探店') || s.includes('习惯') || s.includes('弹唱')) key = 'LIFE';
  return SCENES.find((x) => x.key === key) || SCENES[2];
}

function resolveImg(url, env) {
  if (!url || typeof url !== 'string') return '';
  if (env && env.mode === 'cloud') {
    const cover = /\/uploads\/scenery\/(szu-(?:yh-(?:0[1-9]|1[0-8])|lh-(?:0[1-9]|1[0-4])))\.(?:webp|jpg)/i.exec(url);
    if (cover) return '/assets/scenery/' + cover[1].toLowerCase() + '.jpg';
    const buddy = /^\/uploads\/scenery\/(buddy-photo-[\w-]+)\.webp$/.exec(url);
    if (buddy) return '/modules/social/demo/' + buddy[1] + '.jpg';
    const real = /^\/uploads\/scenery\/(szu-real-[\w-]+)\.webp$/.exec(url);
    if (real) return '/modules/post/demo/' + real[1] + '.jpg';
    const demo = /^\/uploads\/scenery\/((?:avatar|demo-photo|user-photo|spot-inner|postcard-art)-[\w-]+)\.webp$/.exec(url);
    if (demo) return '/modules/agent/demo/' + demo[1] + '.jpg';
  }
  if (env && /^\/(?:uploads\/|api\/files\/)/.test(url) && /^https?:\/\//.test(env.apiBaseUrl || '')) {
    return env.apiBaseUrl.replace(/\/api\/?$/, '').replace(/\/$/, '') + url;
  }
  return url;
}

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

function buildCommonChips(common) {
  if (!common || typeof common !== 'object') return [];
  const chips = [];
  (common.TAG || []).slice(0, 3).forEach((t) => chips.push('🏷 ' + t));
  (common.CIRCLE || []).slice(0, 2).forEach((c) => chips.push('◎ ' + c));
  (common.LOCATION || []).slice(0, 2).forEach((l) => chips.push('📍 ' + l));
  return chips.slice(0, 5);
}

function mapRichItem(item, tab, env) {
  const id = String(item.id ?? item.userId ?? item.circleId ?? '');
  const title = String(item.name || item.title || item.nickname || '未命名');
  const subtitle = String(
    item.description
    || item.bio
    || item.activityLocation
    || item.campusLocation
    || (item.similarityPercent !== undefined ? `同频度 ${item.similarityPercent}%` : '')
    || ''
  );
  const badge = String(
    item.memberCount !== undefined ? `${item.memberCount} 人`
      : (item.postCount !== undefined ? `${item.postCount} 篇`
        : (item.status || (item.similarityPercent !== undefined ? `${item.similarityPercent}%`
          : (item.similarityScore !== undefined ? `${Math.round(Number(item.similarityScore) * 100)}%` : ''))))
  );

  const sc = sceneInfo(item.category);
  const targetDays = Number(item.targetDays) || 7;
  const dailyMinutes = Number(item.dailyMinutes) || 45;
  const memberCount = Number(item.memberCount || item.signupCount || 1);
  const maxMembers = Number(item.maxMembers || item.capacity || 4);
  const checkinCount = Number(item.checkinCount) || 0;
  const progressPercent = Math.min(100, Math.round((checkinCount / Math.max(1, memberCount * targetDays)) * 100));

  const avatars = (item.participants || item.memberAvatars || item.recentAuthors || []).slice(0, 5).map((a) => ({
    id: String(a.userId || a.id || ''),
    initial: String(a.nickname || '同').slice(0, 1),
    avatarUrl: resolveImg(a.avatarUrl, env),
    checked: Boolean(a.checkedInToday)
  }));

  const rawPhotos = item.recentCheckinPhotos || item.recentPhotos || item.previewPhotos || [];
  const photos = Array.isArray(rawPhotos) ? rawPhotos.slice(0, 3).map((u) => resolveImg(u, env)).filter(Boolean) : [];

  return {
    id,
    tab,
    title,
    subtitle,
    badge,
    coverUrl: resolveImg(item.coverUrl || item.imageUrl || '', env),
    avatarUrl: resolveImg(item.avatarUrl || item.ownerAvatar || '', env),
    initial: title.slice(0, 1),
    categoryLabel: tab === 'circles' ? (item.category || '兴趣圈子') : sc.badge,
    sceneTone: sc.tone,
    campusLocation: item.campusLocation || '',
    ownerNickname: item.ownerNickname || '',
    joined: Boolean(item.joined),
    checkedInToday: Boolean(item.checkedInToday),
    todayCheckinCount: Number(item.todayCheckinCount) || 0,
    memberCount,
    maxMembers,
    targetDays,
    dailyMinutes,
    checkinCount,
    totalFocusMinutes: Number(item.totalFocusMinutes) || 0,
    progressPercent,
    postCount: Number(item.postCount) || 0,
    participantCount: Number(item.participantCount) || 0,
    similarityPercent: item.similarityPercent !== undefined ? Number(item.similarityPercent) : Math.round(Number(item.similarityScore || 0) * 100),
    followed: Boolean(item.followed),
    friend: Boolean(item.friend),
    mutual: Boolean(item.mutual),
    commonChips: buildCommonChips(item.common),
    avatars,
    photos,
    raw: item
  };
}

Page({
  onPageScroll() {
    const pal = this.selectComponent('#xiaoshi');
    if (pal) pal.scrolling();
  },
  data: {
    activeTab: 'circles',
    tabs: [
      { key: 'circles', label: '兴趣圈子' },
      { key: 'buddies', label: '结伴打卡' },
      { key: 'topics', label: '校园话题' },
      { key: 'similar', label: '同频同学' }
    ],
    scenes: SCENES,
    sceneFilter: '',
    pulse: null,
    spotlights: [],
    myTodos: [],
    visibleTodos: [],
    showAllTodos: false,
    items: [],
    loading: false,
    error: '',
    authenticated: false
  },

  onShow() {
    const services = getServices() || {};
    const { auth, unread } = services;
    const authenticated = Boolean(auth && auth.isAuthenticated());
    this.setData({ authenticated });
    if (unread && unread.syncTabBarBadge) unread.syncTabBarBadge();
    if (authenticated) this.loadPulse();
    return this.loadActiveTab();
  },

  onUnload() {
    this.activeRequest = null;
  },

  onPullDownRefresh() {
    this.loadPulse();
    Promise.resolve(this.loadActiveTab()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  loadPulse() {
    if (typeof social.getBuddyPulse !== 'function') return Promise.resolve();
    const services = getServices() || {};
    const env = services.env;
    return social.getBuddyPulse()
      .then((res) => {
        if (!res) return;
        const spotlights = Array.isArray(res.spotlights)
          ? res.spotlights.slice(0, 3).map((s) => mapRichItem(s, 'buddies', env))
          : [];
        const myTodos = Array.isArray(res.myTodos)
          ? res.myTodos.map((s) => Object.assign(mapRichItem(s, 'buddies', env), {
            myStreakDays: Number(s.myStreakDays) || 0
          }))
          : [];
        const visibleTodos = this.data.showAllTodos ? myTodos : myTodos.slice(0, 3);
        this.setData({ pulse: res, spotlights, myTodos, visibleTodos });
      })
      .catch(() => {});
  },

  onSwitchTab(event) {
    const key = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key, items: [], error: '' });
    if (this.data.authenticated) {
      this.loadActiveTab();
    }
  },

  onPickScene(event) {
    const key = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key) || '';
    this.setData({ sceneFilter: key, activeTab: 'buddies', items: [], error: '' });
    if (this.data.authenticated) {
      this.loadActiveTab();
    }
  },

  onJumpBuddies() {
    if (this.data.activeTab !== 'buddies') {
      this.setData({ activeTab: 'buddies', items: [], error: '' });
      this.loadActiveTab();
    }
  },

  onToggleAllTodos() {
    const showAllTodos = !this.data.showAllTodos;
    const visibleTodos = showAllTodos ? this.data.myTodos : this.data.myTodos.slice(0, 3);
    this.setData({ showAllTodos, visibleTodos });
  },

  onOpenSpotlight(event) {
    const itemId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    const { router } = getServices();
    if (itemId && router) return router.openBuddyDetail(itemId);
  },

  loadActiveTab() {
    const services = getServices() || {};
    const { auth, env } = services;
    if (!auth || !auth.isAuthenticated()) {
      this.activeRequest = null;
      this.setData({ authenticated: false, items: [], error: '', loading: false });
      return Promise.resolve();
    }

    const tab = this.data.activeTab;
    const loaders = {
      circles: () => social.listCircles(),
      topics: () => social.listTopics(),
      buddies: () => (this.data.sceneFilter ? social.listBuddies({ category: this.data.sceneFilter }) : social.listBuddies()),
      similar: () => social.listSimilarUsers()
    };

    this.setData({ loading: true, error: '' });
    const request = (loaders[tab] || loaders.circles)();
    this.activeRequest = request;
    return request
      .then((res) => {
        if (this.activeRequest !== request) return;
        const raw = normalizeList(res);
        const items = raw.map((item) => mapRichItem(item, tab, env));
        this.setData({ items });
      })
      .catch((err) => {
        if (this.activeRequest !== request) return;
        this.setData({
          items: [],
          error: (err && err.message) || '同频数据暂未就绪，请稍后重试'
        });
      })
      .finally(() => {
        if (this.activeRequest === request) this.setData({ loading: false });
      });
  },

  onGoLogin() {
    const { auth, router } = getServices();
    auth.saveRedirect(router.ROUTES.SOCIAL);
    return router.openLogin();
  },

  onOpenAgent() {
    const { router } = getServices();
    return router.openAgentChat('推荐适合我的深大结伴阅读或自习同频同学');
  },

  onOpenItem(event) {
    const itemId = event.currentTarget.dataset.id;
    const { router } = getServices();
    if (this.data.activeTab === 'circles') return router.openCircleDetail(itemId);
    if (this.data.activeTab === 'topics') return router.openTopicDetail(itemId);
    if (this.data.activeTab === 'buddies') return router.openBuddyDetail(itemId);
    return router.openUserProfile(itemId);
  },

  onCreateBuddyDirect() {
    const { router } = getServices();
    return router.openBuddyEditor();
  },

  onCreate() {
    const { router } = getServices();
    return this.data.activeTab === 'circles' ? router.openCircleEditor() : router.openBuddyEditor();
  }
});
