var api = require('../../services/client');
var model = require('../../services/post-model');

Page({
  data: {
    title: '',
    content: '',
    titleLength: 0,
    contentLength: 0,
    imagePath: '',
    imageSize: 0,
    tags: [],
    moods: [],
    locations: [],
    tagOptions: [],
    moodOptions: [],
    locationOptions: [],
    tagIds: [],
    mood: '',
    campusLocation: '',
    configError: '',
    error: '',
    status: 'idle',
    uploading: false,
    submitting: false,
    polishVisible: false
  },

  onLoad: function () {
    this._generation = 0;
    this.loadConfig();
  },

  onUnload: function () {
    this._generation += 1;
  },

  loadConfig: function () {
    var self = this;
    var generation = this._generation;
    return api.loadConfig().then(function (config) {
      if (generation !== self._generation) return;
      self.setData({
        tags: config.tags,
        moods: config.moods,
        locations: config.locations,
        tagOptions: model.decorateOptions(config.tags, self.data.tagIds),
        moodOptions: model.decorateOptions(config.moods, self.data.mood),
        locationOptions: model.decorateOptions(config.locations, self.data.campusLocation),
        configError: config.tags.length || config.moods.length || config.locations.length
          ? ''
          : '标签、心情和地点配置尚未接入；可先发布不带选项的印记。'
      });
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ configError: error.message });
    });
  },

  onTitleInput: function (event) {
    var value = event.detail.value || '';
    this.setData({ title: value, titleLength: value.length });
  },

  onContentInput: function (event) {
    var value = event.detail.value || '';
    this.setData({ content: value, contentLength: value.length });
  },

  onImageChange: function (event) {
    this.setData({
      imagePath: event.detail.path || '',
      imageSize: event.detail.size || 0,
      error: ''
    });
  },

  onImageError: function (event) {
    this.setData({ error: event.detail.message || '选择图片失败' });
  },

  onTagsChange: function (event) {
    var values = event.detail.values || [];
    this.setData({ tagIds: values, tagOptions: model.decorateOptions(this.data.tags, values) });
  },

  onMoodChange: function (event) {
    var value = event.detail.value || '';
    this.setData({ mood: value, moodOptions: model.decorateOptions(this.data.moods, value) });
  },

  onLocationChange: function (event) {
    var value = event.detail.value || '';
    this.setData({ campusLocation: value, locationOptions: model.decorateOptions(this.data.locations, value) });
  },

  onOpenPolish: function () {
    if (!String(this.data.title || '').trim() && !String(this.data.content || '').trim()) {
      wx.showToast({ title: '请先写一点标题或正文草稿', icon: 'none' });
      return;
    }
    this.setData({ polishVisible: true, error: '' });
  },

  onClosePolish: function () {
    this.setData({ polishVisible: false });
  },

  onApplyPolish: function (event) {
    var detail = (event && event.detail) || {};
    var nextTitle = detail.polishedTitle || this.data.title;
    var nextContent = detail.polishedContent || this.data.content;
    var nextMood = detail.recommendedMood || this.data.mood;
    var nextTagIds = this.data.tagIds.slice();
    var recTags = Array.isArray(detail.recommendedTags) ? detail.recommendedTags : [];
    var availableTags = Array.isArray(this.data.tags) ? this.data.tags : [];

    if (recTags.length && availableTags.length) {
      var matched = [];
      for (var i = 0; i < recTags.length && matched.length < 5; i += 1) {
        var rec = recTags[i] || {};
        var recId = rec.id ? String(rec.id) : '';
        var recName = rec.name ? String(rec.name).toLowerCase() : '';
        for (var j = 0; j < availableTags.length; j += 1) {
          var opt = availableTags[j];
          var optVal = String(opt.value || '');
          var optLabel = String(opt.label || '').toLowerCase();
          if ((recId && optVal === recId) || (recName && optLabel === recName)) {
            if (matched.indexOf(optVal) === -1) matched.push(optVal);
            break;
          }
        }
      }
      if (matched.length) nextTagIds = matched;
    }

    this.setData({
      title: nextTitle,
      titleLength: String(nextTitle || '').length,
      content: nextContent,
      contentLength: String(nextContent || '').length,
      mood: nextMood,
      moodOptions: model.decorateOptions(this.data.moods, nextMood),
      tagIds: nextTagIds,
      tagOptions: model.decorateOptions(this.data.tags, nextTagIds),
      polishVisible: false
    });
    wx.showToast({ title: '已采用拾光润色建议', icon: 'none' });
  },

  onSubmit: function () {
    var self = this;
    if (this.data.submitting || this.data.uploading) return;
    this.setData({ error: '', status: 'validating' });
    var draft;
    try {
      draft = model.validateDraft(this.data);
    } catch (error) {
      this.setData({ error: error.message, status: 'error' });
      return;
    }
    this.setData({
      submitting: true,
      uploading: !!draft.imagePath,
      status: draft.imagePath ? 'uploading' : 'submitting'
    });
    return Promise.resolve()
      .then(function () {
        if (!draft.imagePath) return '';
        // 创建失败后重试时复用本次会话已上传的地址，避免重复产生媒体文件。
        if (self._uploadedPath === draft.imagePath) return self._uploadedUrl;
        return api.uploadImage(draft.imagePath).then(function (url) {
          self._uploadedPath = draft.imagePath;
          self._uploadedUrl = url;
          return url;
        });
      })
      .then(function (imageUrl) {
        self.setData({ uploading: false, status: 'submitting' });
        return api.createPost(model.toCreatePayload(draft, imageUrl));
      })
      .then(function (post) {
        self.setData({ submitting: false, status: 'success' });
        wx.showToast({ title: '发布成功', icon: 'success' });
        Promise.resolve().then(function () { return api.openHome(); }).catch(function () {});
        return post;
      })
      .catch(function (error) {
        // 失败时保留草稿与已选图片，用户可直接重试，不必重新输入。
        self.setData({
          submitting: false,
          uploading: false,
          status: 'error',
          error: error.message
        });
      });
  }
});
