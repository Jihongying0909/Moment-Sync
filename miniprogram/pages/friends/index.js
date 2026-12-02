const { getServices } = require('../../app');

Page({
  data: {
    // 增加两个 Tab
    activeTab: 'friends', // friends, requests, following, followers
    friendsList: [],
    requestsList: [],
    followingList: [],
    followersList: [],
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
    const { http, auth } = getServices();
    const myId = (auth.getUser() || {}).id;
    
    try {
      if (this.data.activeTab === 'friends') {
        const res = await http.request({ path: '/friends?page=1&pageSize=50', method: 'GET' });
        this.setData({ friendsList: res.items || [] });
      } 
      else if (this.data.activeTab === 'requests') {
        const res = await http.request({ path: '/friends/requests?direction=incoming&status=PENDING', method: 'GET' });
        const list = (res.items || []).map(item => ({ ...item, senderName: `用户 ${item.senderId}` }));
        this.setData({ requestsList: list });
      }
      else if (this.data.activeTab === 'following') {
        const res = await http.request({ path: `/users/${myId}/following?page=1&pageSize=50`, method: 'GET' });
        this.setData({ followingList: res.items || [] });
      }
      else if (this.data.activeTab === 'followers') {
        const res = await http.request({ path: `/users/${myId}/followers?page=1&pageSize=50`, method: 'GET' });
        this.setData({ followersList: res.items || [] });
      }
    } catch (err) {
      // 报错时清空列表，防止页面白屏
      this.setData({ friendsList: [], requestsList: [], followingList: [], followersList: [] });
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