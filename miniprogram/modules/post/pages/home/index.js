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
  backToTop(){wx.pageScrollTo({scrollTop:0,duration:280})},
  onPageScroll(event){
    const show=!!event&&event.scrollTop>750
    if(show!==!!this.data.showTop)this.setData({showTop:show})
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  greetCloud: function () {
    this.setData({cloudHappy:true});
    clearTimeout(this._cloudTimer);
    this._cloudTimer=setTimeout(()=>this.setData({cloudHappy:false}),950);
  },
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
    this._loadedPage = 0;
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
    clearTimeout(this._cloudTimer);
    this._resonanceGeneration += 1;
    this._generation += 1;
  },

  loadResonances: function () {
    var self = this;
    var generation = this._resonanceGeneration = (this._resonanceGeneration || 0) + 1;
    return api.loadResonances().then(function (items) {
      if (generation === self._resonanceGeneration) self.setData({ resonances: items.slice(0, 3), resonanceLoaded: true, resonanceFailed: false });
    }).catch(function () {
      // 共振条保留展示，加载失败或暂无数据时显示空态提示，不阻塞首页流。
      if (generation === self._resonanceGeneration) self.setData({ resonances: [], resonanceLoaded: true, resonanceFailed: true });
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
    this._loadedPage = 0;
    this._retrySilently = false;
    this.setData({ items: [], total: 0, page: 0, hasMore: false, error: '', loaded: false });
    return this.fetchPage(1, this._generation);
  },

  // 静默刷新：不清空已展示卡片，也不丢失已翻页加载的后续数据；
  // 用最新第 1 页覆盖同 ID 卡片，并同步浅灰留言框与共振条。
  // 注意：只刷新了第 1 页，已加载页码必须保持不变，否则下次触底会重复拼接中间页。
  refreshSilently: function () {
    var self = this;
    var generation = this._generation = (this._generation || 0) + 1;
    this._retrySilently = false;
    var list = typeof api.listFeed === 'function' ? api.listFeed : api.listPosts;
    var resonances = typeof api.loadResonances === 'function'
      ? api.loadResonances().catch(function () { return null; })
      : Promise.resolve(null);
    this.setData({ loading: true });
    return Promise.all([
      list({ tab: this.data.tab, page: 1, pageSize: PAGE_SIZE }),
      resonances
    ]).then(function (results) {
      if (generation !== self._generation) return;
      var result = results[0] || {};
      var fresh = Array.isArray(result.items) ? result.items : [];
      var seen = {};
      var merged = [];
      // 第 1 页新数据优先，已翻页的旧卡片按原顺序补齐并按 ID 去重。
      fresh.concat(self.data.items || []).forEach(function (item) {
        var key = item && String(item.id);
        if (!key || seen[key]) return;
        seen[key] = true;
        merged.push(item);
      });
      var total = Number(result.total);
      var hasMore = !isNaN(total) && result.total !== ''
        ? merged.length < total
        : !!result.hasMore;
      var loadedPage = self._loadedPage || self.data.page || 1;
      self.setData({
        items: merged, total: result.total, page: loadedPage,
        hasMore: hasMore, loaded: true, error: ''
      });
      if (Array.isArray(results[1])) {
        self.setData({ resonances: results[1].slice(0, 3), resonanceLoaded: true });
      }
      return self.loadCommentPreviews(merged, generation);
    }).catch(function () {
      // 静默刷新失败保留现有列表，重试时继续走静默刷新，避免丢掉已翻页数据。
      if (generation === self._generation) self._retrySilently = true;
    }).then(function () {
      if (generation === self._generation) self.setData({ loading: false });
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
      var incoming = Array.isArray(result.items) ? result.items : [];
      var combined = page === 1 ? incoming : (self.data.items || []).concat(incoming);
      // 分页期间有新印记发布时，offset 可能重叠；按 ID 去重，避免重复卡片。
      var seen = {};
      var items = combined.filter(function (item) {
        var key = item && String(item.id);
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
      });
      self._loadedPage = page === 1 ? 1 : Math.max(self._loadedPage || 0, result.page || page);
      self.setData({
        items: items, total: result.total, page: self._loadedPage,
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
      // 按当前列表 ID 定位下标，避免异步期间列表变化导致预览写错卡片。
      (self.data.items || []).forEach(function (item, index) {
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
    return this.fetchPage((this._loadedPage || this.data.page) + 1, this._generation);
  },

  onRetry: function () {
    if (this.data.loading) return;
    if (this._retrySilently) return this.refreshSilently();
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

  // 卡片爱心=点赞（同频 RESONATE）：收藏单独处理。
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
    if(!self._liking) self._liking = new Set();
    if(self._liking.has(id)) return;
    self._liking.add(id);
    return api.toggleReaction(id, 'RESONATE', active).then(function () {
      // 异步期间可能触发静默刷新，重新按 ID 定位，避免写错卡片。
      index = -1;
      for (var i = 0; i < self.data.items.length; i += 1) {
        if (String(self.data.items[i].id) === id) { index = i; break; }
      }
      if (index < 0) return;
      var reactions = (self.data.items[index].reactions || []).slice();
      if (active) reactions = reactions.filter(function (item) { return item !== 'RESONATE'; });
      else if (reactions.indexOf('RESONATE') === -1) reactions.push('RESONATE');
      var patch = {};
      var row=self.data.items[index];
      if ((row.reactions || []).includes('RESONATE') === active) {
        patch['items[' + index + '].likeCount']=Math.max(0,(row.likeCount||0)+(active?-1:1));
        patch['items[' + index + '].reactionCount']=Math.max(0,(row.reactionCount||0)+(active?-1:1));
      }
      patch['items[' + index + '].reactions'] = reactions;
      patch['items[' + index + '].likeBurst'] = !active;
      self.setData(patch);
      if(active) wx.showToast({ title: '已取消点赞', icon: 'none' });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }).finally(function(){ self._liking.delete(id); });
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
