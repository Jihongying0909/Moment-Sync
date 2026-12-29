const { getServices } = require('../../../../app');

Page({
    openPerson: require('../../../../services/open-person'),

  data: {
    spotId: '',
    spot: null,
    scope: 'public', // mine | public | postcards
    tabs: [
      { key: 'mine', label: '我的打卡' },
      { key: 'public', label: '同频图墙' },
      { key: 'postcards', label: '明信片廊' }
    ],
    feedItems: [],
    feedPage: 1,
    feedTotal: 0,
    feedHasMore: false,
    feedLoading: false,
    feedError: '',
    matchedUsers: [],
    wishBusy: false,
    loading: false,
    error: ''
  },

  onLoad(options) {
    const spotId = options && (options.spotId || options.id) ? String(options.spotId || options.id) : '';
    this.setData({ spotId });
  },

  onShow() {
    if (!this.data.spotId) {
      this.setData({ error: '缺少风物点位 ID' });
      return;
    }
    this.loadSpotAndFeed();
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadSpotAndFeed()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  loadSpotAndFeed() {
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.getSpotDetail(this.data.spotId)
      .then((spot) => {
        this.setData({ spot });
        if (typeof wx !== 'undefined' && wx.setNavigationBarTitle) {
          wx.setNavigationBarTitle({ title: spot.name });
        }
        return this.loadFeed(1);
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载风物详情失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  loadFeed(page = 1) {
    const { scenery } = getServices();
    const requestId = (this.feedRequestId || 0) + 1;
    this.feedRequestId = requestId;
    this.setData({ feedLoading: true, feedError: '' });
    return scenery.getSpotFeed(this.data.spotId, { scope: this.data.scope, page, size: 12 })
      .then((res) => {
        if (this.feedRequestId !== requestId) return;
        const items = page === 1 ? res.items : this.data.feedItems.concat(res.items);
        this.setData({
          feedItems: items,
          feedPage: res.page,
          feedTotal: res.total,
          feedHasMore: res.hasMore
        });
      })
      .catch((err) => {
        if (this.feedRequestId !== requestId) return;
        this.setData({ feedError: (err && err.message) || '加载共享风物墙失败' });
      })
      .finally(() => {
        if (this.feedRequestId === requestId) this.setData({ feedLoading: false });
      });
  },

  onRetryFeed() {
    return this.loadFeed(1);
  },

  onSwitchScope(event) {
    const scope = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.scope;
    if (!scope || scope === this.data.scope) return;
    this.setData({ scope, feedItems: [], feedPage: 1, feedHasMore: false });
    return this.loadFeed(1);
  },

  onLoadMore() {
    if (this.data.feedLoading || !this.data.feedHasMore) return;
    return this.loadFeed(this.data.feedPage + 1);
  },

  onToggleWish() {
    const spot = this.data.spot;
    if (!spot || this.data.wishBusy) return;
    const { scenery } = getServices();
    const nextWished = !spot.wished;
    const targetMonth = (spot.bloomMonths && spot.bloomMonths[0]) || (new Date().getMonth() + 1);

    this.setData({ wishBusy: true });
    return scenery.toggleWish(spot.id, nextWished, targetMonth)
      .then((res) => {
        this.setData({
          spot: Object.assign({}, spot, {
            wished: res.wished,
            wishUserCount: res.wishUserCount
          }),
          matchedUsers: res.matchedUsers || []
        });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: res.wished ? '已标记想去，快约同频搭子吧' : '已取消想去', icon: 'none' });
        }
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ wishBusy: false });
      });
  },

  onCheckInPublish() {
    const spot = this.data.spot;
    if (!spot) return;
    const { router } = getServices();
    return router.openPublish({
      scenerySpotId: spot.id,
      scenerySpotName: spot.name,
      sceneryCampus: spot.campus,
      spotName: spot.name,
      campusLocation: spot.name
    });
  },

  onMakePostcard() {
    const spot = this.data.spot;
    if (!spot) return;
    const { router } = getServices();
    return router.openSceneryPostcard({ spotId: spot.id });
  },

  onStartPhotoBuddy() {
    const spot = this.data.spot;
    if (!spot) return;
    const { router } = getServices();
    const targetMonth = (spot.bloomMonths && spot.bloomMonths[0]) || (new Date().getMonth() + 1);
    return router.openBuddyEditor({
      spotName: spot.name,
      campusLocation: spot.locationHint || spot.name,
      targetMonth: String(targetMonth)
    });
  },

  onTapFeedItem(event) {
    const idx = Number(event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.index);
    const item = this.data.feedItems[idx];
    if (!item) return;
    if (item.itemType === 'POSTCARD') {
      if (item.coverUrl && typeof wx !== 'undefined' && wx.previewImage) {
        const urls = this.data.feedItems.filter((x) => x.itemType === 'POSTCARD' && x.coverUrl).map((x) => x.coverUrl);
        require('../../../../services/cloud-images').preview({ current: item.coverUrl, urls: urls.length ? urls : [item.coverUrl] });
      }
      return;
    }
    if (item.id) {
      const { router } = getServices();
      Promise.resolve(router.openDetail(item.id)).catch(() => {});
    }
  },

  onOpenMatchedUser(event) {
    const userId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.userid;
    if (!userId) return;
    const { router } = getServices();
    Promise.resolve(router.openUserProfile(userId)).catch(() => {});
  }
});
