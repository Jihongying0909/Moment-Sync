const { getServices } = require('../../app');

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    authenticated: false,
    user: null,theme:0,
    avatarInitial: '光',
    loading: false,
    error: '',
    relationStats: { followingCount: 0, followerCount: 0, friendCount: 0 },
  },

  onShow() {
    const { unread } = getServices();
    if (unread) unread.syncTabBarBadge();
    this.syncSession(true);
    this.loadRelationStats();
  },

  async loadRelationStats() {
    const { auth, http } = getServices();
    if (!auth.isAuthenticated()) return;
    const user = auth.getUser() || {};
    const id = user.id ? String(user.id) : '';
    if (!id) return;
    try {
      const data = await http.request({ path: `/users/${id}/profile`, method: 'GET' });
      this.setData({
        relationStats: {
          followingCount: data.followingCount || 0,
          followerCount: data.followerCount || 0,
          friendCount: data.friendCount || 0
        }
      });
    } catch (err) {}
  },

  goFriends() { wx.navigateTo({ url: '/pages/friends/index' }); },
  goNotifications() { wx.navigateTo({ url: '/pages/notifications/index' }); },

  onPullDownRefresh() {
    Promise.resolve(this.syncSession(true)).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  syncSession(fetchRemote) {
    const { auth, http } = getServices();
    const authenticated = auth.isAuthenticated();
    const cachedUser = auth.getUser();
    this.applyUser(authenticated, cachedUser);

    if (!authenticated || !fetchRemote) {
      return Promise.resolve();
    }

    this.setData({ loading: true, error: '' });
    return auth.fetchCurrentUser(http)
      .then((freshUser) => {
        this.applyUser(auth.isAuthenticated(), freshUser);
      })
      .catch((err) => {
        this.setData({
          authenticated: auth.isAuthenticated(),
          error: (err && err.message) || '刷新个人信息失败'
        });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  applyUser(authenticated, user) {
    const name = (user && user.nickname) || '校园同学';
    this.setData({
      authenticated,
      theme:authenticated&&user?this.savedCover(user):0,
      user: authenticated ? user : null,
      avatarInitial: name.slice(0, 1)
    });
  },

  ensureAuthedNavigate(targetRoute, action) {
    const { auth, router } = getServices();
    if (!auth.isAuthenticated()) {
      auth.saveRedirect(targetRoute);
      return router.openLogin();
    }
    return action(router);
  },

  onGoLogin() {
    const { auth, router } = getServices();
    auth.saveRedirect(router.ROUTES.PROFILE);
    return router.openLogin();
  },

  onOpenPublish() {
    return this.ensureAuthedNavigate('/modules/post/pages/publish/index', (router) => router.openPublish());
  },
  onOpenSceneryAlbum() {
    return this.ensureAuthedNavigate('/modules/scenery/pages/album/index', (router) => router.openSceneryAlbum());
  },
  onOpenMyPostcards() {
    return this.ensureAuthedNavigate('/modules/scenery/pages/album/index?tab=postcards', (router) =>
      router.openSceneryAlbum({ tab: 'postcards' })
    );
  },
  changeCover(){
    const theme=(this.data.theme+1)%3
    this.setData({theme})
    try{wx.setStorageSync('cover:'+this.data.user.id,theme)}catch(e){}
  },
  savedCover(user){
    try{return Number(wx.getStorageSync('cover:'+user.id))||0}catch(e){return 0}
  },
  onOpenMemoryView(event) {
    const view = event.currentTarget.dataset.view;
    if (!['calendar', 'footprint', 'badges', 'film'].includes(view)) return;
    return this.ensureAuthedNavigate('/modules/memory/pages/timeline/index?view=' + view,
      router => router.openTimeline({ view }));
  },

  onOpenTimeline() {
    return this.ensureAuthedNavigate('/modules/memory/pages/timeline/index', (router) => router.openTimeline());
  },
  onOpenStories() {
    return this.ensureAuthedNavigate('/modules/memory/pages/stories/index', (router) => router.openStories());
  },
  onOpenCapsules() {
    return this.ensureAuthedNavigate('/modules/memory/pages/capsules/index', (router) => router.openCapsules());
  },
  onOpenAnnualReport() {
    return this.ensureAuthedNavigate('/modules/memory/pages/annual-report/index', (router) => router.openAnnualReport());
  },
  onOpenAgentChat() {
    return this.ensureAuthedNavigate('/modules/agent/pages/chat/index', (router) => router.openAgentChat());
  },

  onLogout() {
    const { auth } = getServices();
    auth.logout();
    this.applyUser(false, null);
    this.setData({ error: '' });
    if (typeof wx !== 'undefined' && wx.showToast) {
      wx.showToast({ title: '已退出登录', icon: 'none' });
    }
  },

  goEditProfile() { wx.navigateTo({ url: '/pages/edit-profile/index' }); },
  goPassword() { wx.navigateTo({ url: '/pages/password/index' }); },
});