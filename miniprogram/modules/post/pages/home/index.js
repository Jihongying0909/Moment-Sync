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
    resonances: [], resonanceLoaded: false,
    items: [], total: 0, page: 0, hasMore: false,
    loading: false, error: '', loaded: false
  },

  onLoad: function () {
    this._generation = 0;
    this._hasShown = false;
    this.refresh();
    this.loadResonances();
  },

  // 从详情页回复/点赞/收藏后返回首页时同步最新列表与留言预览，
  // 否则首页会一直停留在旧数据，直到发布下一条印记触发 reLaunch 重建首页。
  onShow: function () {
    if (!this._hasShown) {
      this._hasShown = true;
      return;
    }
    return this.refreshSilently();
  },

  onUnload: function () {
    this._resonanceGeneration += 1;
    this._generation += 1;
  },

  loadResonances: function () {
    var self = this;
    var generation = this._resonanceGeneration = (this._resonanceGeneration || 0) + 1;
    return api.loadResonances().then(function (items) {
      if (generation === self._resonanceGeneration) self.setData({ resonances: items.slice(0, 3), resonanceLoaded: true });
    }).catch(function () {
      // 共振条保留展示，加载失败或暂无数据时显示空态提示，不阻塞首页流。
      if (generation === self._resonanceGeneration) self.setData({ resonances: [], resonanceLoaded: true });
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

  // 静默刷新：不清空已展示卡片，也不丢失已翻页加载的后续数据；
  // 用最新第 1 页覆盖同 ID 卡片，并同步浅灰留言框与共振条。
  refreshSilently: function () {
    var self = this;
    var generation = this._generation = (this._generation || 0) + 1;
    this._retryPage = 1;
    var list = typeof api.listFeed === 'function' ? api.listFeed : api.listPosts;
    var resonances = typeof api.loadResonances === 'function'
      ? api.loadResonances().catch(function () { return null; })
      : Promise.resolve(null);
    return Promise.all([
      list({ tab: this.data.tab, page: 1, pageSize: PAGE_SIZE }),
      resonances
    ]).then(function (results) {
      if (generation !== self._generation) return;
      var result = results[0] || {};
      var fresh = Array.isArray(result.items) ? result.items : [];
      var freshIds = {};
      fresh.forEach(function (item) { freshIds[String(item.id)] = true; });
      var merged = fresh.concat((self.data.items || []).filter(function (item) {
        return !freshIds[String(item.id)];
      }));
      self.setData({
        items: merged, total: result.total, page: result.page,
        hasMore: result.hasMore, loaded: true, error: ''
      });
      if (Array.isArray(results[1])) {
        self.setData({ resonances: results[1].slice(0, 3), resonanceLoaded: true });
      }
      return self.loadCommentPreviews(merged, generation);
    }).catch(function () {
      // 静默刷新失败保留现有列表，用户仍可下拉刷新或点重试。
    });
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
      // 浅灰留言框：每条印记取最新两条评论；接口不可用或失败时静默跳过，不阻断列表。
      self.loadCommentPreviews(items, generation);
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ error: error.message });
    }).then(function () {
      if (generation === self._generation) self.setData({ loading: false });
    });
  },

  // 为首页卡片加载最新两条留言，逐条失败不影响其他卡片。
  loadCommentPreviews: function (items, generation) {
    var self = this;
    var source = Array.isArray(items) ? items : [];
    var request = typeof api.request === 'function' ? api.request : null;
    var ids = source.map(function (item) { return item && item.id; }).filter(Boolean);
    if (!request || !ids.length) return Promise.resolve();
    return Promise.all(ids.map(function (id) {
      return request('/posts/' + id + '/comments', 'GET', { page: 1, pageSize: 2 })
        .then(function (result) {
          var comments = result && Array.isArray(result.items) ? result.items : [];
          return { id: String(id), comments: comments.slice(0, 2).map(function (item) {
            return {
              id: String(item.id || ''),
              author: item.author || {},
              content: item.content || ''
            };
          }) };
        }).catch(function () { return { id: String(id), comments: [] }; });
    })).then(function (previews) {
      if (generation !== self._generation) return;
      var byId = {};
      previews.forEach(function (entry) { byId[entry.id] = entry.comments; });
      var patch = {};
      source.forEach(function (item, index) {
        // 留言被删除后也要把浅灰留言框清空，不能保留旧预览。
        if (item && Object.prototype.hasOwnProperty.call(byId, String(item.id))) {
          patch['items[' + index + '].commentPreviews'] = byId[String(item.id)];
        }
      });
      if (Object.keys(patch).length) self.setData(patch);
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
    var item = this.data.resonances[event.currentTarget.dataset.index];
    if (!item) return;
    if ((item.kind === 'LOCATION' || item.kind === 'TOPIC') && item.eventDay && item.label) {
      return wx.navigateTo({
        url: '/modules/post/pages/resonance/index?kind=' + encodeURIComponent(item.kind)
          + '&eventDay=' + encodeURIComponent(item.eventDay) + '&label=' + encodeURIComponent(item.label),
        fail: function () { wx.showToast({ title: '无法打开共振列表', icon: 'none' }); }
      });
    }
    if (item.postIds && item.postIds.length) {
      return Promise.resolve().then(function () { return api.openDetail(item.postIds[0]); })
        .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
    }
    if (item.label || item.eventDay) {
      var filters = { eventStartDate: item.eventDay, eventEndDate: item.eventDay };
      filters[item.kind === 'TOPIC' ? 'keyword' : 'campusLocation'] = item.label;
      return api.openSearchWith(filters).catch(function (error) {
        wx.showToast({ title: error.message, icon: 'none' });
      });
    }
    wx.showToast({ title: '暂时无法查看这组印记', icon: 'none' });
  },

  onOpenPost: function (event) {
    var source = event.detail || {};
    var id = source.id || (event.currentTarget && event.currentTarget.dataset.id);
    Promise.resolve().then(function () { return api.openDetail(id); })
      .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
  },

  // 卡片爱心=点赞（收藏 FAVORITE）：切图标点亮态，数字是回响数故不变。
  onLikePost: function (event) {
    var self = this;
    var source = event.detail || {};
    var id = String(source.id || '');
    var active = source.active === true;
    if (!id || typeof api.toggleReaction !== 'function') return;
    var index = -1;
    for (var i = 0; i < this.data.items.length; i += 1) {
      if (String(this.data.items[i].id) === id) { index = i; break; }
    }
    if (index < 0) return;
    return api.toggleReaction(id, 'FAVORITE', active).then(function () {
      var reactions = (self.data.items[index].reactions || []).slice();
      if (active) reactions = reactions.filter(function (item) { return item !== 'FAVORITE'; });
      else if (reactions.indexOf('FAVORITE') === -1) reactions.push('FAVORITE');
      var patch = {};
      patch['items[' + index + '].reactions'] = reactions;
      self.setData(patch);
      wx.showToast({ title: active ? '已取消点赞' : '已点赞', icon: 'none' });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    });
  },

  // 卡片气泡=留言：进详情并定位到留言面板。
  onCommentPost: function (event) {
    var source = event.detail || {};
    var id = String(source.id || '');
    if (!id) return;
    var current = api;
    var url = '/modules/post/pages/detail/index?id=' + encodeURIComponent(id) + '&focus=comments';
    if (typeof current.openDetailWith === 'function') {
      return Promise.resolve().then(function () { return current.openDetailWith(id, { focus: 'comments' }); })
        .catch(function (error) { wx.showToast({ title: error.message, icon: 'none' }); });
    }
    return new Promise(function (resolve) {
      wx.navigateTo({ url: url, success: function () { resolve(true); }, fail: function () {
        Promise.resolve().then(function () { return api.openDetail(id); }).then(resolve).catch(function () { resolve(false); });
      } });
    });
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
