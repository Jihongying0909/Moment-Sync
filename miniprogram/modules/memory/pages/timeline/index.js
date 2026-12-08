const memoryApi = require('../../services/client');

Page({
  data: {
    activeView: 'archive', // archive | mood | footprint | favorites
    views: [
      { key: 'archive', label: '时光归档' },
      { key: 'mood', label: '心情统计' },
      { key: 'footprint', label: '校园足迹' },
      { key: 'favorites', label: '收藏回响' }
    ],
    selectedYear: '',
    startDate: '',
    endDate: '',
    availableYears: [],
    totalCount: 0,
    onThisDay: [],
    groups: [],
    moodStats: [],
    footprints: [],
    favorites: [],
    favoritesLoaded: false,
    loading: false,
    error: ''
  },

  onLoad(options) {
    const initialView = options && options.view;
    if (initialView && ['archive', 'mood', 'footprint', 'favorites'].includes(initialView)) {
      this.setData({ activeView: initialView });
    }
    this.loadTimeline();
    if (this.data.activeView === 'favorites') {
      this.loadFavorites();
    }
  },

  onPullDownRefresh() {
    const task = this.data.activeView === 'favorites' ? this.loadFavorites() : this.loadTimeline();
    Promise.resolve(task).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchView(event) {
    const key = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
    if (!key || key === this.data.activeView) return;
    this.setData({ activeView: key, error: '' });
    if (key === 'favorites' && !this.data.favoritesLoaded) {
      this.loadFavorites();
    }
  },

  onSelectYear(event) {
    const year = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.year;
    const nextYear = year === this.data.selectedYear ? '' : (year || '');
    this.setData({ selectedYear: nextYear, startDate: '', endDate: '' });
    this.loadTimeline();
  },

  onStartDateChange(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({ startDate: value, selectedYear: '' });
    if (!this.data.endDate || value <= this.data.endDate) {
      this.loadTimeline();
    }
  },

  onEndDateChange(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({ endDate: value, selectedYear: '' });
    if (!this.data.startDate || value >= this.data.startDate) {
      this.loadTimeline();
    }
  },

  onClearDateFilter() {
    this.setData({ selectedYear: '', startDate: '', endDate: '' });
    this.loadTimeline();
  },

  loadTimeline() {
    this.setData({ loading: true, error: '' });
    return memoryApi.getTimeline({
      year: this.data.selectedYear,
      startDate: this.data.startDate,
      endDate: this.data.endDate
    }).then((data) => {
      const years = data.availableYears.length ? data.availableYears : this.data.availableYears;
      this.setData({
        totalCount: data.totalCount,
        onThisDay: data.onThisDay,
        groups: data.groups,
        moodStats: data.moodStats,
        footprints: data.footprints,
        availableYears: years
      });
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载个人时光轴失败，请稍后重试' });
    }).finally(() => {
      this.setData({ loading: false });
    });
  },

  loadFavorites() {
    this.setData({ loading: true, error: '' });
    return memoryApi.getFavorites().then((res) => {
      this.setData({
        favorites: res.items,
        favoritesLoaded: true
      });
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载收藏与回响失败，请稍后重试' });
    }).finally(() => {
      this.setData({ loading: false });
    });
  },

  onRetry() {
    if (this.data.activeView === 'favorites') {
      return this.loadFavorites();
    }
    return this.loadTimeline();
  },

  onOpenPost(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(memoryApi.openPost(id)).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开印记', icon: 'none' });
      }
    });
  },

  onOpenSceneryAlbum() {
    Promise.resolve(memoryApi.openSceneryAlbum()).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开校园风物集章册', icon: 'none' });
      }
    });
  }
});
