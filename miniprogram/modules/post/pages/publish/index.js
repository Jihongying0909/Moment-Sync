var api = require('../../services/client');
var model = require('../../services/post-model');
var week2 = require('../../services/week2-model');

var DRAFT_KEY = 'moment_sync_post_draft';

function pickerOption(options, event) {
  var index = event && event.detail && event.detail.value;
  if (typeof index === 'string' && /^(0|[1-9]\d*)$/.test(index)) index = Number(index);
  return Number.isInteger(index) && index >= 0 ? options[index] : undefined;
}

function circleOptions(circles, circleId) {
  var list = [{ value: '', label: '不加入圈子' }].concat(circles);
  var index = list.findIndex(function (item) { return item.value === circleId; });
  // 编辑或恢复草稿时，原圈子可能不在第一页中。
  if (index === -1) index = list.push({ value: circleId, label: '原圈子' }) - 1;
  return { circleId: circleId, circleOptions: list, circleIndex: index };
}

function blankDraft() {
  return {
    title: '', content: '', media: [],
    eventDate: '', visibility: 'PUBLIC', circleId: '',
    unlockAt: '', tagIds: [], mood: '', campusLocation: ''
  };
}

Page({
  data: {
    mode: 'create',
    postId: '',
    title: '', content: '', titleLength: 0, contentLength: 0,
    media: [],
    imagePath: '', imageSize: 0,
    eventDate: '', visibility: 'PUBLIC', visibilityOptions: [
      { value: 'PUBLIC', label: '所有人公开' },
      { value: 'CONNECTIONS', label: '关注者/好友可见' },
      { value: 'PRIVATE', label: '仅自己可见' }
    ],
    circleId: '', circleOptions: [], circleIndex: 0,
    unlockAt: '', isCapsule: false,
    tags: [], moods: [], locations: [],
    tagOptions: [], moodOptions: [], locationOptions: [],
    tagIds: [], mood: '', campusLocation: '',
    configError: '', error: '', status: 'idle',
    uploading: false, submitting: false,
    polishVisible: false
  },

  onLoad: function (options) {
    this._generation = 0;
    var id = options && options.id;
    if (id && /^[1-9]\d*$/.test(String(id))) {
      this.setData({ mode: 'edit', postId: String(id) });
      wx.setNavigationBarTitle && wx.setNavigationBarTitle({ title: '编辑印记' });
      this.loadPost(String(id));
    } else {
      this.restoreDraft();
    }
    this.loadConfig();
    this.loadCircles();
  },

  onUnload: function () {
    this._generation += 1;
    if (this.data.status !== 'success') this.saveDraft();
  },

  // 编辑模式回填已有印记
  loadPost: function (id) {
    var self = this;
    var generation = this._generation;
    return api.getPostV2(id).then(function (post) {
      if (generation !== self._generation) return;
      self._originalUnlockAt = post.unlockAt || "";
      self.setData({
        title: post.title, titleLength: post.title.length,
        content: post.content, contentLength: post.content.length,
        media: post.media || [],
        eventDate: post.eventDate || '',
        visibility: post.visibility || 'PUBLIC',
        unlockAt: post.unlockAt || '',
        isCapsule: !!post.unlockAt,
        tagIds: post.tags.map(function (tag) { return tag.id; }).filter(Boolean),
        mood: post.mood || '', campusLocation: post.campusLocation || ''
      });
      self.setData(circleOptions(self._circles || [], post.circleId || ''));
      self.refreshOptionSelection();
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ error: error.message });
    });
  },

  refreshOptionSelection: function () {
    this.setData({
      tagOptions: model.decorateOptions(this.data.tags, this.data.tagIds),
      moodOptions: model.decorateOptions(this.data.moods, this.data.mood),
      locationOptions: model.decorateOptions(this.data.locations, this.data.campusLocation)
    });
  },

  saveDraft: function () {
    if (this.data.mode === 'edit') return;
    try {
      wx.setStorageSync(DRAFT_KEY, {
        title: this.data.title, content: this.data.content,
        media: this.data.media, eventDate: this.data.eventDate,
        visibility: this.data.visibility, circleId: this.data.circleId,
        unlockAt: this.data.unlockAt, tagIds: this.data.tagIds,
        mood: this.data.mood, campusLocation: this.data.campusLocation
      });
    } catch (error) { /* 存储不可用时忽略 */ }
  },

  restoreDraft: function () {
    try {
      var draft = wx.getStorageSync(DRAFT_KEY);
      if (!draft || !draft.title) return;
      this.setData({
        title: draft.title || '', titleLength: (draft.title || '').length,
        content: draft.content || '', contentLength: (draft.content || '').length,
        media: draft.media || [], eventDate: draft.eventDate || '',
        visibility: draft.visibility || 'PUBLIC', circleId: draft.circleId || '',
        unlockAt: draft.unlockAt || '', isCapsule: !!draft.unlockAt,
        tagIds: draft.tagIds || [], mood: draft.mood || '',
        campusLocation: draft.campusLocation || ''
      });
    } catch (error) { /* 忽略损坏的草稿 */ }
  },

  clearDraft: function () {
    try { wx.removeStorageSync(DRAFT_KEY); } catch (error) { /* 忽略 */ }
  },

  loadConfig: function () {
    var self = this;
    var generation = this._generation;
    return api.loadConfig().then(function (config) {
      if (generation !== self._generation) return;
      self.setData({
        tags: config.tags, moods: config.moods, locations: config.locations
      });
      self.refreshOptionSelection();
      if (!config.tags.length && !config.moods.length && !config.locations.length) {
        self.setData({ configError: '标签、心情和地点配置尚未接入；可先发布不带选项的印记。' });
      }
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ configError: error.message });
    });
  },

  loadCircles: function () {
    var self = this;
    var generation = this._generation;
    return api.loadCircles().then(function (circles) {
      if (generation !== self._generation) return;
      self._circles = circles;
      self.setData(circleOptions(circles, self.data.circleId));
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
  onMediaChange: function (event) {
    var detail = event.detail || {};
    var media = detail.media || (detail.path ? [{ path: detail.path, type: 'IMAGE', size: detail.size || 0 }] : []);
    this.setData({
      media: media,
      imagePath: detail.path !== undefined ? detail.path : (media[0] ? media[0].path : ''),
      imageSize: detail.size !== undefined ? detail.size : 0,
      error: ''
    });
  },
  onMediaError: function (event) {
    this.setData({ error: event.detail.message || '选择媒体失败' });
  },
  // 第一周单图接口的兼容别名
  onImageChange: function (event) { this.onMediaChange(event); },
  onImageError: function (event) { this.onMediaError(event); },
  onEventDateChange: function (event) {
    this.setData({ eventDate: event.detail.value || '' });
  },
  onVisibilityChange: function (event) {
    var option = pickerOption(this.data.visibilityOptions, event);
    if (option) this.setData({ visibility: option.value });
  },
  onCircleChange: function (event) {
    var option = pickerOption(this.data.circleOptions, event);
    if (option) this.setData({ circleId: option.value, circleIndex: this.data.circleOptions.indexOf(option) });
  },
  onCapsuleToggle: function (event) {
    var checked = event.detail.value;
    if (Array.isArray(checked)) checked = checked.length > 0;
    this.setData({ isCapsule: !!checked, unlockAt: checked ? this.data.unlockAt : '' });
  },
  onUnlockAtChange: function (event) {
    this.setData({ unlockAt: event.detail.value || '' });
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
    // 兼容两种润色返回：公共组件给 recommendedTags（对象数组），第二周接口给 tagIds（ID 数组）。
    var nextTagIds = this.data.tagIds.slice();
    var recTags = Array.isArray(detail.recommendedTags) ? detail.recommendedTags : [];
    var availableTags = Array.isArray(this.data.tags) ? this.data.tags : [];

    if (!recTags.length && Array.isArray(detail.tagIds) && detail.tagIds.length) {
      nextTagIds = detail.tagIds.map(String).filter(function (id) { return !!id; }).slice(0, 5);
    }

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
      draft = week2.validateDraft(Object.assign({}, this.data, {
        unlockAt: this.data.isCapsule ? this.data.unlockAt : '',
        now: Date.now(),
        existingUnlockAt: this.data.mode === "edit" ? this._originalUnlockAt : ""
      }));
    } catch (error) {
      this.setData({ error: error.message, status: 'error' });
      return;
    }

    // 上传缓存：同一本地路径只在会话内上传一次，失败重试不会重复产生媒体。
    if (!this._uploaded) this._uploaded = {};
    var uploaded = this._uploaded;
    // 防御：旧版 model 归一化结果可能没有 media 字段，按 imagePath 补一个图片项。
    var media = Array.isArray(draft.media) ? draft.media : [];
    if (!media.length && draft.imagePath) {
      media = [{ path: draft.imagePath, type: 'IMAGE', size: draft.imageSize || 0, sortOrder: 0 }];
    }
    // 编辑回填的媒体 path 可能是远端 URL，统一取 path/url 并把已上传地址写入缓存，避免重复上传。
    media = media.map(function (item) { return Object.assign({}, item, { path: item.path || item.url }); });
    media.forEach(function (item) { if (/^https?:\/\//.test(item.path || '') || /^\/api\//.test(item.path || '')) uploaded[item.path] = item.url || item.path; });
    var pending = media.filter(function (item) { return !uploaded[item.path]; });
    this.setData({
      submitting: true, uploading: pending.length > 0,
      status: pending.length ? 'uploading' : 'submitting'
    });

    // 兼容第一周 stub：只提供 uploadImage 时走单图上传，否则走第二周媒体上传。
    function uploadOne(item) {
      if (typeof api.uploadMedia === 'function') {
        return api.uploadMedia(item.path, item.type).then(function (result) {
          return { path: item.path, url: result.url || '', type: item.type };
        });
      }
      return api.uploadImage(item.path).then(function (url) {
        return { path: item.path, url: url, type: item.type };
      });
    }

    return Promise.resolve()
      .then(function () {
        if (!pending.length) return media.map(function (item) { return { path: item.path, url: uploaded[item.path], type: item.type }; });
        return pending.reduce(function (chain, item) {
          return chain.then(function (acc) {
            return uploadOne(item).then(function (result) {
              uploaded[item.path] = result.url;
              acc.push(result);
              return acc;
            });
          });
        }, Promise.resolve([])).then(function (newResults) {
          return media.map(function (item) { return uploaded[item.path] || (item.url || ''); })
            .map(function (url, index) { return { path: media[index].path, url: url, type: media[index].type }; });
        });
      })
      .then(function (urls) {
        self.setData({ uploading: false, status: 'submitting' });
        // 兼容第一周 model：无第二周 toPayload 时按旧字段生成发布体。
        var firstUrl = '';
        for (var u = 0; u < urls.length; u += 1) {
          if (urls[u] && /^https?:\/\//.test(urls[u].url || '')) { firstUrl = urls[u].url; break; }
        }
        var payload = typeof week2.toPayload === 'function'
          ? week2.toPayload(draft, urls)
          : model.toCreatePayload(draft, firstUrl);
        if (self.data.mode === 'edit') {
          return api.updatePost(self.data.postId, payload);
        }
        return api.createPost(payload);
      })
      .then(function (post) {
        self.setData({ submitting: false, status: 'success' });
        self.clearDraft();
        wx.showToast({ title: self.data.mode === 'edit' ? '已保存' : '发布成功', icon: 'success' });
        Promise.resolve().then(function () { return post.locked && api.openCapsules ? api.openCapsules() : api.openHome(); }).catch(function () {});
        return post;
      })
      .catch(function (error) {
        // 失败保留草稿与已上传地址，用户可直接重试。
        self.setData({ submitting: false, uploading: false, status: 'error', error: error.message });
      });
  }
});
