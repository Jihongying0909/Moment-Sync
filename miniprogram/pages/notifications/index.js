const { getServices } = require('../../app');

Page({
  data: {
    notifications: []
  },

  onShow() {
    this.loadNotifications();
  },

  async loadNotifications() {
    const { http } = getServices();
    try {
      const res = await http.request({ path: '/notifications?page=1&pageSize=20', method: 'GET' });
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