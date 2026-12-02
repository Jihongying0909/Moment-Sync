const { getServices } = require('../../app');

Page({
  data: { oldPassword: '', newPassword: '', submitting: false },
  
  onInput(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); },

  async onSubmit() {
    const { oldPassword, newPassword } = this.data;
    if (!oldPassword || newPassword.length < 8) {
      return wx.showToast({ title: '请填写正确的密码格式', icon: 'none' });
    }

    this.setData({ submitting: true });
    const { http, auth } = getServices();

    try {
      await http.request({
        path: '/users/me/password',
        method: 'PUT',
        data: { oldPassword, newPassword }
      });
      
      wx.showToast({ title: '密码已修改，请重新登录', icon: 'none' });
      // 修改密码后 Token 失效，必须清理并跳回登录页
      setTimeout(() => {
        auth.logout();
        wx.reLaunch({ url: '/pages/login/index' });
      }, 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '修改失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});