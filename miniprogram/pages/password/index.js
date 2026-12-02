const { getServices } = require('../../app');

// 手动计算 UTF-8 字节长度，兼容小程序真机环境
function utf8ByteLength(str) {
  const text = String(str || '');
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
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
    if (utf8ByteLength(newPassword) > 72) return wx.showToast({ title: '新密码长度超出限制', icon: 'none' });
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
      auth.logout();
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