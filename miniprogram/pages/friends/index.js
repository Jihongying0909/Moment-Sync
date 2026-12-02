const { getServices } = require('../../app');

Page({
  data: {
    activeTab: 'friends', // friends(好友列表) 或 requests(申请审批)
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
        this.setData({ requestsList: res.items || [] });
      }
    } catch (err) {
      wx.showToast({ title: '加载失败', icon: 'none' });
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
        data: { action } // 'ACCEPT' 或 'REJECT'
      });
      wx.showToast({ title: action === 'ACCEPT' ? '已通过' : '已拒绝', icon: 'success' });
      this.loadData(); // 刷新列表
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    }
  },
  
  goUserProfile(e) {
    const { id } = e.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/user-profile/index?id=${id}` });
  }
});