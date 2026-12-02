const { getServices } = require('../../app');

Page({
  data: {
    activeTab: 'friends', // friends 或 requests
    friendsList: [],
    requestsList: [],
    loading: false
  },

  onShow() {
    this.loadData();
  },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab }, () => {
      this.loadData();
    });
  },

  async loadData() {
    this.setData({ loading: true });
    const { http } = getServices();
    try {
      if (this.data.activeTab === 'friends') {
        const res = await http.request({ path: '/friends?page=1&pageSize=50', method: 'GET' });
        this.setData({ friendsList: res.items || [] });
      } else {
        const res = await http.request({ path: '/friends/requests?direction=incoming&status=PENDING', method: 'GET' });
        const list = (res.items || []).map(item => ({ ...item, senderName: `用户 ${item.senderId}` }));
        this.setData({ requestsList: list });
      }
    } catch (err) {
      this.setData({ friendsList: [], requestsList: [] });
    } finally {
      this.setData({ loading: false });
    }
  },

  async handleRequest(e) {
    const { id, action } = e.currentTarget.dataset;
    const { http } = getServices();
    try {
      await http.request({
        path: `/friends/requests/${id}`,
        method: 'PATCH',
        data: { action }
      });
      wx.showToast({ title: action === 'ACCEPT' ? '已通过' : '已拒绝', icon: 'success' });
      this.loadData();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },
  
  goUserProfile(e) {
    const { id } = e.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/user-profile/index?id=${id}` });
  }
});