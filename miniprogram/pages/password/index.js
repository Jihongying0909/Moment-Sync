const { getServices } = require('../../app');

function utf8ByteLength(str) {
  return new TextEncoder().encode(str).length; // 如果小程序环境不支持，可退回手动计算
}

Page({
  data: { oldPassword: '', newPassword: '', confirmPassword: '', submitting: false },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  async onSubmit() {
    const { oldPassword, newPassword, confirmPassword } = this.data;
    if (!oldPassword || !newPassword) return wx.showToast({ title: '请填写密码', icon: 'none' });
    if (newPassword.length < 8) return wx.showToast({ title: '新密码至少8位', icon: 'none' });
    if (newPassword !== confirmPassword) return wx.showToast({ title: '两次密码不一致', icon: 'none' });

    this.setData({ submitting: true });
    const { http, auth } = getServices();

    try {
      await http.request({
        path: '/users/me/password',
        method: 'PUT',
        data: { oldPassword, newPassword }
      });
      
      wx.showToast({ title: '修改成功，请重新登录', icon: 'none' });
      auth.logout(); // 后端使旧 token 失效，前端必须清理
      setTimeout(() => {
        wx.reLaunch({ url: '/pages/login/index' });
      }, 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '修改失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});