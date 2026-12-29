// 同频广场 Tab 宿主入口（预留给吉虹颖继续扩展圈子详情/圈主面板/话题页/双人时光线/搭子详情）。
// 仅调用真实 V2 后端接口，不内置任何演示假数据。

const { getServices } = require('../../../../app');
const social = require('../../services/client');

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    activeTab: 'circles',
    tabs: [
      { key: 'circles', label: '同频圈子' },
      { key: 'topics', label: '同频话题' },
      { key: 'buddies', label: '校园搭子' },
      { key: 'similar', label: '同频同学' }
    ],
    items: [],
    loading: false,
    error: '',
    authenticated: false
  },

  onShow() {
    const { auth, unread } = getServices();
    const authenticated = auth.isAuthenticated();
    this.setData({ authenticated });
    if (unread) unread.syncTabBarBadge();
    return this.loadActiveTab();
  },

  onUnload() {
    this.activeRequest = null;
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadActiveTab()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchTab(event) {
    const key = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key, items: [], error: '' });
    if (this.data.authenticated) {
      this.loadActiveTab();
    }
  },

  loadActiveTab() {
    const { auth } = getServices();
    if (!auth.isAuthenticated()) {
      this.activeRequest = null;
      this.setData({ authenticated: false, items: [], error: '', loading: false });
      return Promise.resolve();
    }

    const tab = this.data.activeTab;
    const loaders = { circles: social.listCircles, topics: social.listTopics, buddies: social.listBuddies, similar: social.listSimilarUsers };

    this.setData({ loading: true, error: '' });
    const request = (loaders[tab] || social.listCircles)();
    this.activeRequest = request;
    return request
      .then((res) => {
        if (this.activeRequest !== request) return;
        const raw = normalizeList(res);
        const items = raw.map((item) => ({
          id: String(item.id ?? item.userId ?? item.circleId ?? ''),
          title: String(item.name || item.title || item.nickname || '未命名'),
          subtitle: String(
            item.description
            || item.activityLocation
            || item.campusLocation
            || (item.similarityPercent !== undefined ? `同频度 ${item.similarityPercent}%` : '')
            || ''
          ),
          badge: String(
            item.memberCount !== undefined ? `${item.memberCount} 人`
              : (item.status || (item.similarityScore !== undefined ? `${Math.round(Number(item.similarityScore) * 100)}%` : ''))
          ),
          raw: item
        }));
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
    return router.openAgentChat('推荐和我同频的校园同学');
  },

  onOpenItem(event) {
    const itemId = event.currentTarget.dataset.id;
    const { router } = getServices();
    if (this.data.activeTab === 'circles') return router.openCircleDetail(itemId);
    if (this.data.activeTab === 'topics') return router.openTopicDetail(itemId);
    if (this.data.activeTab === 'buddies') return router.openBuddyDetail(itemId);
    return router.openUserProfile(itemId);
  },

  onCreate() {
    const { router } = getServices();
    return this.data.activeTab === 'circles' ? router.openCircleEditor() : router.openBuddyEditor();
  }
});
