var api = require('../../services/client');
var week2 = require('../../services/week2-model');

var PAGE_SIZE = 20;
var TABS = [
  { value: 'latest', label: '最新' },
  { value: 'following', label: '关注' },
  { value: 'similar', label: '同频推荐' },
  { value: 'hot', label: '热门' },
  { value: 'circle', label: '圈子' }
];

Page({
  data: {
    tabs: TABS,
    tab: 'latest',
    resonances: [],
    items: [], total: 0, page: 0, hasMore: false,
    loading: false, error: '', loaded: false
  },

  onLoad: function () {
    this._generation = 0;
    this.loadResonances();
    this.refresh();
  },

  onUnload: function () {
    this._generation += 1;
  },

  loadResonances: function () {
    var self = this;
    var generation = this._generation;
    return api.loadResonances().then(function (items) {
      if (generation === self._generation) self.setData({ resonances: items.slice(0, 3) });
    }).catch(function () {
      // 共振条为增强功能，失败时不阻塞首页流。
    });
  },

  onTabChange: function (event) {
    var tab = week2.feedTab(event.currentTarget.dataset.tab);
    if (tab === this.data.tab) return;
    this.setData({ tab: tab });
    this.refresh();
  },

  refresh: function () {
    this._generation += 1;
    this._retryPage = 1;
    this.setData({ items: [], total: 0, page: 0, hasMore: false, error: '', loaded: false });
    return this.fetchPage(1, this._generation);
  },

  fetchPage: function (page, generation) {
    var self = this;
    this._retryPage = page;
    this.setData({ loading: true, error: '' });
    // 兼容第一周 stub：无 listFeed 时回落 listPosts。
    var list = typeof api.listFeed === 'function' ? api.listFeed : api.listPosts;
    return list({ tab: this.data.tab, page: page, pageSize: PAGE_SIZE }).then(function (result) {
      if (generation !== self._generation) return;
      var items = page === 1 ? result.items : self.data.items.concat(result.items);
      self.setData({
        items: items, total: result.total, page: result.page,
        hasMore: result.hasMore, loaded: true
      });
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ error: error.message });
    }).then(function () {
      if (generation === self._generation) self.setData({ loading: false });
    });
  },

  onMore: function () {
    if (this.data.loading || !this.data.hasMore) return;
    return this.fetchPage(this.data.page + 1, this._generation);
  },

  onRetry: function () {
    if (this.data.loading) return;
    return this.fetchPage(this._retryPage || 1, this._generation);
  },

  onPullDownRefresh: function () {
    var self = this;
    return Promise.all([this.refresh(), this.loadResonances()])
      .then(function () { wx.stopPullDownRefresh(); });
  },

  onReachBottom: function () {
    this.onMore();
  },

  onResonance: function (event) {
    var dataset = event.currentTarget.dataset || {};
    var postIds = dataset.ids || '';
    var self = this;
    // 有 postIds：后端已给出聚合内印记，进入第一条详情。
    if (postIds) {
      return Promise.resolve().then(function () { return api.openDetail(String(postIds).split(',')[0]); })
        .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
    }
    // 无 postIds：后端共振仅返回地点/话题 + 日期 + 数量，降级到聚合检索列表。
    var item = (self.data.resonances || []).filter(function (entry) {
      return String(entry.id) === String(dataset.id);
    })[0] || {};
    if (!item.label && !item.eventDay) {
      wx.showToast({ title: '该共振暂未提供可查看的印记', icon: 'none' });
      return;
    }
    var filters = {};
    if (item.kind === 'TOPIC') filters.keyword = item.label;
    else filters.campusLocation = item.label;
    filters.eventStartDate = item.eventDay;
    filters.eventEndDate = item.eventDay;
    var navigate = typeof api.openSearchWith === 'function' ? api.openSearchWith : api.openSearch;
    return Promise.resolve().then(function () { return navigate(filters); })
      .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  },

  onOpenPost: function (event) {
    var source = event.detail || {};
    var id = source.id || (event.currentTarget && event.currentTarget.dataset.id);
    Promise.resolve().then(function () { return api.openDetail(id); })
      .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  },

  onOpenPublish: function () {
    Promise.resolve().then(function () { return api.openPublish(); })
      .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  },

  onOpenSearch: function () {
    Promise.resolve().then(function () { return api.openSearch(); })
      .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  },

  onOpenAgentChat: function () {
    Promise.resolve().then(function () {
      return typeof api.openAgentChat === 'function' ? api.openAgentChat() : false;
    }).catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  }
});
