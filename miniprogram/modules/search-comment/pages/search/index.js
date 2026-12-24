const api = require('../../services/client');
const postApi = require('../../../post/services/client');
const week2 = require('../../../post/services/week2-model');

const SORTS = [
  { value: '', label: '默认排序' },
  { value: 'rating', label: '按评分' },
  { value: 'hot', label: '按热度' },
  { value: 'latest', label: '按最新' }
];
const MEDIA_TYPES = [
  { value: '', label: '全部媒体' },
  { value: 'IMAGE', label: '图文' },
  { value: 'VIDEO', label: '视频' }
];

Page({
  data: {
    keyword: '', tagId: '', tags: [], tagsError: '', tagsLoading: false,
    items: [], total: 0, page: 0, loading: false, error: '', hasMore: false, searched: false,
    // 高级筛选
    showAdvanced: false,
    startDate: '', endDate: '', eventStartDate: '', eventEndDate: '',
    mood: '', campusLocation: '', mediaType: '', circleId: '',
    sortBy: '', sortOrder: 'DESC',
    sorts: SORTS, mediaTypes: MEDIA_TYPES
  },
  onLoad(options) {
    this._generation = 0;
    // 时光共振降级跳转：接受 campusLocation / eventStartDate / eventEndDate / keyword。
    const incoming = options || {};
    const carried = {};
    ['campusLocation', 'eventStartDate', 'eventEndDate', 'keyword'].forEach(field => {
      if (incoming[field]) carried[field] = decodeURIComponent(incoming[field]);
    });
    this.setData(carried);
    this.loadTags();
    this.runSearch();
  },
  onUnload() { this._generation += 1; },
  onInput(event) { this.setData({ keyword: event.detail.value }); },
  onConfirm() { this.runSearch(); },
  onClear() {
    this.setData({
      keyword: '', tagId: '', startDate: '', endDate: '',
      eventStartDate: '', eventEndDate: '', mood: '', campusLocation: '',
      mediaType: '', circleId: '', sortBy: '', sortOrder: 'DESC'
    });
    this.runSearch();
  },
  onTag(event) { this.setData({ tagId: String(event.currentTarget.dataset.id || '') }); this.runSearch(); },
  toggleAdvanced() { this.setData({ showAdvanced: !this.data.showAdvanced }); },
  onFieldInput(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [field]: event.detail.value });
  },
  onFieldChange(event) {
    const field = event.currentTarget.dataset.field;
    if (field) this.setData({ [field]: event.detail.value });
  },
  onMediaType(event) { this.setData({ mediaType: event.currentTarget.dataset.value || '' }); },
  onSort(event) {
    const value = event.currentTarget.dataset.value || '';
    this.setData({ sortBy: value });
  },
  onApplyAdvanced() { this.setData({ showAdvanced: false }); this.runSearch(); },
  async loadTags() {
    if (this.data.tagsLoading) return;
    this.setData({ tagsLoading: true, tagsError: '' });
    try { this.setData({ tags: await api.loadTags() }); }
    catch (error) { this.setData({ tagsError: error.message }); }
    finally { this.setData({ tagsLoading: false }); }
  },
  runSearch() {
    this._generation += 1;
    // 分页固定在已提交的条件上，输入框中未提交的文字不会污染下一页。
    this._query = {
      keyword: this.data.keyword.trim(), tagId: this.data.tagId,
      startDate: this.data.startDate, endDate: this.data.endDate,
      eventStartDate: this.data.eventStartDate, eventEndDate: this.data.eventEndDate,
      mood: this.data.mood, campusLocation: this.data.campusLocation,
      mediaType: this.data.mediaType, circleId: this.data.circleId,
      sortBy: this.data.sortBy, sortOrder: this.data.sortOrder
    };
    this.setData({ items: [], total: 0, page: 0, error: '', hasMore: false, searched: false });
    return this.fetchPage(1, this._generation);
  },
  async fetchPage(page, generation) {
    this._retryPage = page;
    this.setData({ loading: true, error: '' });
    try {
      const advanced = typeof api.advancedSearch === 'function';
      const search = advanced ? api.advancedSearch : api.search;
      // 第一周 search(query) 从对象里读 page/pageSize；第二周 advancedSearch(query,page,size)。
      const result = advanced
        ? await search(this._query, page, 20)
        : await search(Object.assign({}, this._query, { page, pageSize: 20 }));
      if (generation !== this._generation) return;
      // 时光索引与首页共用 post-card，先按首页契约归一化再注入卡片。
      const raw = Array.isArray(result.items) ? result.items : [];
      const normalize = typeof week2.normalizePost === 'function' ? week2.normalizePost : (item => item);
      const incoming = raw.map(item => normalize(item) || item);
      // 分页期间排序/新结果可能导致 offset 重叠；按 ID 去重，避免重复卡片。
      const seen = {};
      const items = (page === 1 ? incoming : this.data.items.concat(incoming)).filter(item => {
        const key = item && String(item.id);
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
      });
      // 不依赖后端 hasMore，按已取条数与总数判断，兼容旧接口响应。
      const hasMore = typeof result.hasMore === 'boolean'
        ? result.hasMore
        : items.length < Number(result.total || 0);
      this.setData({ items, total: result.total, page, hasMore, searched: true });
      this.loadCommentPreviews(items, generation);
    } catch (error) {
      if (generation === this._generation) this.setData({ error: error.message });
    } finally {
      if (generation === this._generation) this.setData({ loading: false });
    }
  },
  // 为时光索引卡片加载最新两条留言；单条失败不影响其余卡片。
  loadCommentPreviews(items, generation) {
    const source = Array.isArray(items) ? items : [];
    const request = typeof api.request === 'function' ? api.request : null;
    const ids = source.map(item => item && item.id).filter(Boolean);
    if (!request || !ids.length) return Promise.resolve();
    return Promise.all(ids.map(id =>
      request('/posts/' + id + '/comments', 'GET', { page: 1, pageSize: 2 })
        .then(result => {
          const comments = result && Array.isArray(result.items) ? result.items : [];
          return { id: String(id), comments: comments.slice(0, 2).map(item => ({
            id: String(item.id || ''), author: item.author || {}, content: item.content || ''
          })) };
        }).catch(() => ({ id: String(id), comments: [] }))
    )).then(previews => {
      if (generation !== this._generation) return;
      const byId = {};
      previews.forEach(entry => { byId[entry.id] = entry.comments; });
      const patch = {};
      (this.data.items || []).forEach((item, index) => {
        const key = String(item && item.id);
        // 留言被删除后也要清空浅灰留言框，按当前列表 ID 定位避免下标漂移。
        if (Object.prototype.hasOwnProperty.call(byId, key)) {
          patch['items[' + index + '].commentPreviews'] = byId[key];
        }
      });
      if (Object.keys(patch).length) this.setData(patch);
    });
  },
  // 卡片爱心=点赞（收藏 FAVORITE），与首页一致。
  onLikePost(event) {
    const source = event.detail || {};
    const id = String(source.id || '');
    const active = source.active === true;
    if (!id || typeof postApi.toggleReaction !== 'function') return;
    const index = this.data.items.findIndex(item => String(item.id) === id);
    if (index < 0) return;
    return postApi.toggleReaction(id, 'FAVORITE', active).then(() => {
      let reactions = (this.data.items[index].reactions || []).slice();
      if (active) reactions = reactions.filter(item => item !== 'FAVORITE');
      else if (reactions.indexOf('FAVORITE') === -1) reactions.push('FAVORITE');
      const patch = {};
      patch['items[' + index + '].reactions'] = reactions;
      this.setData(patch);
      wx.showToast({ title: active ? '已取消点赞' : '已点赞', icon: 'none' });
    }).catch(error => wx.showToast({ title: error.message, icon: 'none' }));
  },
  // 卡片气泡=留言，进详情并定位留言区。
  onCommentPost(event) {
    const id = String((event.detail || {}).id || '');
    if (!id) return;
    const url = '/modules/post/pages/detail/index?id=' + encodeURIComponent(id) + '&focus=comments';
    return new Promise(resolve => {
      wx.navigateTo({ url, success: () => resolve(true), fail: () => {
        Promise.resolve().then(() => api.openPost(id)).then(resolve).catch(() => resolve(false));
      } });
    });
  },
  onOpenPost(event) {
    const id = String((event.detail || {}).id || '');
    if (!id) return;
    Promise.resolve().then(() => api.openPost(id))
      .catch(error => wx.showToast({ title: error.message, icon: 'none' }));
  },
  onMore() {
    if (!this.data.loading && this.data.hasMore) return this.fetchPage(this.data.page + 1, this._generation);
  },
  onRetry() { if (!this.data.loading) return this.fetchPage(this._retryPage || 1, this._generation); },
  onReachBottom() { this.onMore(); },
  async onPullDownRefresh() { try { await this.runSearch(); } finally { wx.stopPullDownRefresh(); } },
  onOpen(event) {
    Promise.resolve().then(() => api.openPost(event.currentTarget.dataset.id))
      .catch(error => wx.showToast({ title: error.message, icon: 'none' }));
  }
});
