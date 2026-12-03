const { getServices } = require('../../app');

Page({
  data: {
    nickname: '', bio: '', avatarUrl: '',
    tagList: [], selectedTagIds: [], submitting: false, profileStatus: 'idle'
  },

  onLoad() {
    return this.loadProfile();
  },

  async loadProfile() {
    if (this.data.profileStatus === 'loading') return;
    const { http } = getServices();
    this.setData({ profileStatus: 'loading' });
    try {
      const user = await http.request({ path: '/users/me', method: 'GET' });
      this.setData({
        nickname: user.nickname || '',
        bio: user.bio || '',
        avatarUrl: user.avatarUrl || '',
        selectedTagIds: (user.interests || []).map(t => String(t.id)),
        profileStatus: 'ready'
      });
      this.loadTags();
    } catch (err) {
      this.setData({ profileStatus: 'error' });
    }
  },

  async loadTags() {
    const { http } = getServices();
    try {
      const tags = await http.request({ path: '/tags', method: 'GET' });
      const tagList = (tags || []).map(t => ({
        id: String(t.id),
        name: t.name,
        selected: this.data.selectedTagIds.includes(String(t.id))
      }));
      this.setData({ tagList });
    } catch (err) {}
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  toggleTag(e) {
    const id = String(e.currentTarget.dataset.id);
    let selected = this.data.selectedTagIds.slice();
    if (selected.includes(id)) {
      selected = selected.filter(t => t !== id);
    } else {
      if (selected.length >= 5) return wx.showToast({ title: '最多选5个', icon: 'none' });
      selected.push(id);
    }
    const tagList = this.data.tagList.map(t => ({ ...t, selected: selected.includes(t.id) }));
    this.setData({ selectedTagIds: selected, tagList });
  },

  async chooseAvatar() {
    const { http, auth } = getServices();
    wx.chooseMedia({
      count: 1, mediaType: ['image'],
      success: async (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        wx.showLoading({ title: '上传中...' });
        try {
          if (http.uploadImage) {
            const imageUrl = await http.uploadImage(tempFilePath);
            this.setData({ avatarUrl: imageUrl });
          } else {
            // 兜底：如果 http.js 没封装 uploadImage，使用原生上传
            const baseUrl = (http.getBaseUrl && http.getBaseUrl()) || 'http://localhost:8080';
            const token = auth.getToken();
            const uploadRes = await new Promise((resolve, reject) => {
              wx.uploadFile({
                url: `${String(baseUrl).replace(/\/+$/, '')}/api/files/images`,
                filePath: tempFilePath,
                name: 'file',
                header: token ? { Authorization: `Bearer ${token}` } : {},
                success: resolve, fail: reject
              });
            });
            const body = JSON.parse(uploadRes.data);
            if (body.code === 0 && body.data) {
              this.setData({ avatarUrl: body.data.imageUrl || body.data.url });
            } else {
              throw new Error(body.message || '上传失败');
            }
          }
          wx.showToast({ title: '上传成功', icon: 'success' });
        } catch (err) {
          wx.showToast({ title: err.message || '上传失败', icon: 'none' });
        } finally { wx.hideLoading(); }
      }
    });
  },

  async onSubmit() {
    if (this.data.profileStatus !== 'ready' || this.data.submitting) return;
    const { nickname, bio, avatarUrl, selectedTagIds } = this.data;
    if (!nickname) return wx.showToast({ title: '昵称不能为空', icon: 'none' });

    this.setData({ submitting: true });
    const { http, auth } = getServices();

    try {
      await http.request({
        path: '/users/me/profile',
        method: 'PUT',
        data: { nickname, bio: bio || null, avatarUrl: avatarUrl || null, tagIds: selectedTagIds }
      });
      
      const updatedUser = await http.request({ path: '/users/me', method: 'GET' });
      if (auth.setUser) auth.setUser(updatedUser);
      else wx.setStorageSync('moment_sync_user', updatedUser);

      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
