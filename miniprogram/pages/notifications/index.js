const { getServices } = require('../../app');

Page({
  data: {
    activeTab: '', // '' 为全部
    notifications: [],
    tabs: [
      { label: '全部', value: '' },
      { label: '互动', value: 'INTERACTION' },
      { label: '评论', value: 'COMMENT' },
      { label: '社交', value: 'RELATION' },
      { label: '系统', value: 'SYSTEM' }
    ]
  },

  onShow() { this.loadNotifications(); },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.val }, () => this.loadNotifications());
  },

  async loadNotifications() {
    const { http } = getServices();
    try {
      let path = '/notifications?page=1&pageSize=20';
      if (this.data.activeTab) path += `&category=${this.data.activeTab}`;
      const res = await http.request({ path, method: 'GET' });
      this.setData({ notifications: res.items || [] });
    } catch (err) {
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  async markAllRead() {
    const { http } = getServices();
    try {
      await http.request({ path: '/notifications/read-all', method: 'PUT' });
      wx.showToast({ title: '已全部已读', icon: 'success' });
      this.loadNotifications();
    } catch (err) {}
  }
});