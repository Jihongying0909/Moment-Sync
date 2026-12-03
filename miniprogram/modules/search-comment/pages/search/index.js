const api = require('../../services/client');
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
      const items = page === 1 ? result.items : this.data.items.concat(result.items);
      // 不依赖后端 hasMore，按已取条数与总数判断，兼容旧接口响应。
      const hasMore = typeof result.hasMore === 'boolean'
        ? result.hasMore
        : items.length < Number(result.total || 0);
      this.setData({ items, total: result.total, page, hasMore, searched: true });
    } catch (error) {
      if (generation === this._generation) this.setData({ error: error.message });
    } finally {
      if (generation === this._generation) this.setData({ loading: false });
    }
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
