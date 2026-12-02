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

  async toggleFollow() {
    const { http } = getServices();
    const { profile, userId } = this.data;
    const isFollowing = profile.following;
    try {
      await http.request({
        path: `/users/${userId}/follow`,
        method: isFollowing ? 'DELETE' : 'POST'
      });
      this.loadProfile();
      wx.showToast({ title: isFollowing ? '已取消关注' : '已关注', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  openTimeline() {
    return getServices().router.openDualTimeline(this.data.userId);
  },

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
      if (!(await router.openChatRoom(res.id))) throw new Error('无法打开会话');
    } catch (err) {
      wx.showToast({ title: err.message || '无法发起聊天，必须是好友', icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  }
});
