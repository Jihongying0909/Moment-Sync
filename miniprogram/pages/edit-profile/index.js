const { getServices } = require('../../app');

Page({
  data: {
    nickname: '',
    bio: '',
    avatarUrl: '',
    submitting: false
  },

  onLoad() {
    // 页面加载时，获取当前用户信息回填
    const { auth } = getServices();
    const user = auth.getUser() || {};
    this.setData({
      nickname: user.nickname || '',
      bio: user.bio || '',
      avatarUrl: user.avatarUrl || ''
    });
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  // 选头像并上传
  async chooseAvatar() {
    const { http } = getServices();
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success: async (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        wx.showLoading({ title: '上传中...' });
        try {
          // 调用公共层上传接口
          const imageUrl = await http.uploadImage(tempFilePath);
          this.setData({ avatarUrl: imageUrl });
          wx.showToast({ title: '上传成功', icon: 'success' });
        } catch (err) {
          wx.showToast({ title: '上传失败', icon: 'none' });
        } finally {
          wx.hideLoading();
        }
      }
    });
  },

  async onSubmit() {
    const { nickname, bio, avatarUrl } = this.data;
    if (!nickname) return wx.showToast({ title: '昵称不能为空', icon: 'none' });

    this.setData({ submitting: true });
    const { http, auth } = getServices();

    try {
      // 调用 api.md 的 PUT /api/users/me/profile
      await http.request({
        path: '/users/me/profile',
        method: 'PUT',
        data: { nickname, bio, avatarUrl }
      });
      
      // 更新成功后，重新拉取一次个人信息存到本地
      const updatedUser = await http.request({ path: '/users/me', method: 'GET' });
      // 这里假设 auth 有 saveUser 或者类似方法更新本地缓存，如果没有可以直接强刷
      wx.setStorageSync('moment_sync_user', updatedUser); 
      
      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});