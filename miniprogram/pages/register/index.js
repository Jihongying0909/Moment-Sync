const { getServices } = require('../../app');

Page({
  data: {
    username: '',
    password: '',
    nickname: '',
    submitting: false
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  async onSubmit() {
    const { username, password, nickname } = this.data;
    if (!username || !password || !nickname) {
      return wx.showToast({ title: '请填写完整信息', icon: 'none' });
    }

    this.setData({ submitting: true });
    const { http } = getServices();

    try {
      // 调用 api.md 里的注册接口
      await http.request({
        path: '/auth/register',
        method: 'POST',
        data: { username, password, nickname }
      });
      
      wx.showToast({ title: '注册成功，请登录', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 1500);
    } catch (err) {
      // 如果用户名重复，后端会返回 409
      wx.showToast({ title: err.message || '注册失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});