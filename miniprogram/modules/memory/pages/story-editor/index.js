const memoryApi = require('../../services/client');
const model = require('../../services/memory-model');

Page({
  data: {
    storyId: '',
    isEdit: false,
    title: '',
    description: '',
    coverUrl: '',
    localCoverPath: '',
    visibility: 'PUBLIC',
    visibilityOptions: [
      { value: 'PUBLIC', label: '公开可见' },
      { value: 'CONNECTIONS', label: '好友与关注可见' },
      { value: 'PRIVATE', label: '仅自己可见' }
    ],
    loading: false,
    uploading: false,
    submitting: false,
    error: ''
  },

  onLoad(options) {
    const storyId = options && options.id ? String(options.id) : '';
    if (storyId) {
      this.setData({ storyId, isEdit: true });
      if (typeof wx !== 'undefined' && wx.setNavigationBarTitle) {
        wx.setNavigationBarTitle({ title: '编辑故事集' });
      }
      this.loadExisting(storyId);
    } else if (typeof wx !== 'undefined' && wx.setNavigationBarTitle) {
      wx.setNavigationBarTitle({ title: '新建故事集' });
    }
  },

  loadExisting(storyId) {
    this.setData({ loading: true, error: '' });
    return memoryApi.getStory(storyId)
      .then((story) => {
        this.setData({
          title: story.title,
          description: story.description,
          coverUrl: story.coverUrl,
          visibility: story.visibility
        });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载故事集信息失败' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onTitleInput(event) {
    this.setData({ title: (event.detail && event.detail.value) || '', error: '' });
  },

  onDescInput(event) {
    this.setData({ description: (event.detail && event.detail.value) || '', error: '' });
  },

  onSelectVisibility(event) {
    const value = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.value;
    if (value) this.setData({ visibility: value });
  },

  onChooseCover() {
    if (this.data.submitting || this.data.uploading) return;
    if (typeof wx === 'undefined' || typeof wx.chooseMedia !== 'function') {
      this.setData({ error: '当前环境不支持选择封面图片' });
      return;
    }
    const self = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success(res) {
        const file = res && res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        self.setData({ localCoverPath: file.tempFilePath, error: '' });
      }
    });
  },

  onRemoveCover() {
    this.setData({ localCoverPath: '', coverUrl: '' });
    this._uploadedCoverPath = '';
    this._uploadedCoverUrl = '';
  },

  onSubmit() {
    if (this.data.submitting || this.data.uploading) return;
    this.setData({ error: '' });

    try {
      model.validateStoryDraft({
        title: this.data.title,
        description: this.data.description,
        visibility: this.data.visibility,
        coverUrl: this.data.coverUrl
      });
    } catch (err) {
      this.setData({ error: err.message });
      return;
    }

    const self = this;
    const needUpload = Boolean(this.data.localCoverPath);
    this.setData({ submitting: true, uploading: needUpload });

    return Promise.resolve()
      .then(() => {
        if (!needUpload) return self.data.coverUrl;
        if (self._uploadedCoverPath === self.data.localCoverPath && self._uploadedCoverUrl) {
          return self._uploadedCoverUrl;
        }
        return memoryApi.uploadCover(self.data.localCoverPath).then((url) => {
          self._uploadedCoverPath = self.data.localCoverPath;
          self._uploadedCoverUrl = url;
          return url;
        });
      })
      .then((finalCoverUrl) => {
        self.setData({ uploading: false });
        const draft = {
          title: self.data.title,
          description: self.data.description,
          visibility: self.data.visibility,
          coverUrl: finalCoverUrl
        };
        return self.data.isEdit
          ? memoryApi.updateStory(self.data.storyId, draft)
          : memoryApi.createStory(draft);
      })
      .then((saved) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: self.data.isEdit ? '已保存修改' : '故事集创建成功', icon: 'success' });
        }
        if (self.data.isEdit && typeof wx !== 'undefined' && wx.navigateBack) {
          wx.navigateBack({ delta: 1 });
        } else if (saved && saved.id) {
          memoryApi.openStoryDetail(saved.id);
        } else if (typeof wx !== 'undefined' && wx.navigateBack) {
          wx.navigateBack({ delta: 1 });
        }
      })
      .catch((err) => {
        self.setData({ error: (err && err.message) || '保存故事集失败，请稍后重试' });
      })
      .finally(() => {
        self.setData({ submitting: false, uploading: false });
      });
  }
});
