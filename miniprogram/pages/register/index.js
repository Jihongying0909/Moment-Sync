const { getServices } = require('../../app');

Page({
  data: { username: '', password: '', nickname: '', submitting: false },

  onInput(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); },

  async onSubmit() {
    const { username, password, nickname } = this.data;
    if (!username || !password || !nickname) return wx.showToast({ title: '请填写完整信息', icon: 'none' });
    if (password.length < 8) return wx.showToast({ title: '密码至少8位', icon: 'none' });

    this.setData({ submitting: true });
    const { http, auth, router } = getServices();

    try {
      const res = await http.request({
        path: '/auth/register',
        method: 'POST',
        data: { username, password, nickname }
      });
      
      // api.md: 注册成功直接返回 token 和 user
      if (auth.saveLogin) {
        auth.saveLogin(res.token, res.user);
      } else {
        wx.setStorageSync('moment_sync_token', res.token);
        wx.setStorageSync('moment_sync_user', res.user);
      }

      wx.showToast({ title: '注册成功', icon: 'success' });
      setTimeout(() => {
        router.openHome({ relaunch: true }); // 直接进首页
      }, 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '注册失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});