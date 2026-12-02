const { getServices } = require('../../app');

Page({
  data: {
    userId: '',
    profile: null,
    loading: true,
    error: ''
  },

  onLoad(options) {
    if (!options.id) {
      return wx.navigateBack();
    }
    this.setData({ userId: options.id });
    this.loadProfile();
  },

  async loadProfile() {
    const { http } = getServices();
    this.setData({ loading: true, error: '' });
    try {
      const data = await http.request({
        path: `/users/${this.data.userId}/profile`,
        method: 'GET'
      });
      this.setData({ profile: data, loading: false });
    } catch (err) {
      this.setData({ error: err.message || '加载失败', loading: false });
    }
  },

  // 关注 / 取消关注
  async toggleFollow() {
    const { http } = getServices();
    const { profile, userId } = this.data;
    const isFollowing = profile.following;
    try {
      await http.request({
        path: `/users/${userId}/follow`,
        method: isFollowing ? 'DELETE' : 'POST'
      });
      // 重新拉取资料更新状态
      this.loadProfile();
      wx.showToast({ title: isFollowing ? '已取消关注' : '已关注', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  // 发起私聊
  async startChat() {
    const { http, router } = getServices();
    const { userId } = this.data;
    wx.showLoading({ title: '创建会话...' });
    try {
      const res = await http.request({
        path: '/chats/conversations',
        method: 'POST',
        data: { type: 'DIRECT', userId: userId }
      });
      wx.hideLoading();
      // 如果已经有 room 页面，可以跳转过去，带上会话 ID
      router.openChatRoom(res.id); 
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '无法发起聊天，必须是好友', icon: 'none' });
    }
  },

  goUserProfile(e) {
    const { id } = e.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/user-profile/index?id=${id}` });
  }
  
});