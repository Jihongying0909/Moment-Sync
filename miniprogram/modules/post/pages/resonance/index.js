const { getServices } = require('../../../../app');

Page({
  data: { label: '', eventDay: '', items: [], page: 0, hasMore: false, loading: false, error: '' },

  onLoad(options) {
    this.kind = options.kind;
    this.setData({ label: decodeURIComponent(options.label || ''), eventDay: options.eventDay });
    return this.loadMore();
  },

  async loadMore() {
    if (this.data.loading) return;
    const { label, eventDay, items } = this.data;
    const page = this.data.page + 1;
    this.setData({ loading: true, error: '' });
    try {
      const result = await getServices().http.request({
        path: '/social/resonances/posts',
        data: { kind: this.kind, label, eventDay, page }
      });
      const seen = {};
      const combined = items.concat(result.items).filter(item => {
        const key = item && String(item.id);
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
      });
      this.setData({ items: combined, page, hasMore: combined.length < result.total });
    } catch (err) {
      this.setData({ error: err.message });
    } finally {
      this.setData({ loading: false });
    }
  },

  openPost(event) {
    return getServices().router.openDetail(event.currentTarget.dataset.id);
  }
});
