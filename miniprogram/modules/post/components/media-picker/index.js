var LIMITS = require('../../services/week2-model').LIMITS;

Component({
  properties: {
    // 第二周改为媒体数组：[{ path, type: 'IMAGE'|'VIDEO', url }]
    media: { type: Array, value: [] },
    // 兼容第一周单图调用方
    path: { type: String, value: '' },
    disabled: { type: Boolean, value: false },
    // multi=true 时事件携带 media 数组；默认保持第一周单图事件结构。
    multi: { type: Boolean, value: false },
    maxCount: { type: Number, value: LIMITS.imageCount },
    maxSizeMb: { type: Number, value: LIMITS.imageMb },
    videoSizeMb: { type: Number, value: LIMITS.videoMb }
  },
  data: {
    items: []
  },
  observers: {
    'media, path': function (media, path) {
      var source = Array.isArray(media) && media.length
        ? media
        : (path ? [{ path: path, type: 'IMAGE' }] : []);
      this.setData({
        items: source.map(function (item, index) {
          return {
            path: item.path || item.url || '',
            type: item.type === 'VIDEO' ? 'VIDEO' : 'IMAGE',
            sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : index
          };
        })
      });
    }
  },
  methods: {
    emitChange: function (items, removed) {
      var first = items.length ? items[0] : null;
      var detail = {
        path: first ? first.path : '',
        size: first ? (first.size || 0) : 0
      };
      if (this.data.multi) {
        detail.media = items;
        detail.removedPath = removed || '';
      }
      this.triggerEvent('change', detail);
    },
    choose: function () {
      if (this.data.disabled) return;
      if (this.data.items.length >= this.data.maxCount) {
        this.triggerEvent('error', { message: '最多添加 ' + this.data.maxCount + ' 个媒体文件' });
        return;
      }
      var self = this;
      var choose = wx.chooseMedia;
      if (!choose) {
        this.triggerEvent('error', { message: '当前微信版本不支持选择媒体' });
        return;
      }
      choose({
        count: 1,
        mediaType: ['image', 'video'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: function (res) {
          var file = res.tempFiles && res.tempFiles[0] ? res.tempFiles[0] : null;
          var path = file ? (file.tempFilePath || file.path) : (res.tempFilePaths && res.tempFilePaths[0]);
          var size = file ? Number(file.size) : 0;
          if (!path) {
            self.triggerEvent('error', { message: '未获取到文件，请重试' });
            return;
          }
          var isVideo = file && file.mediaType === 'video';
          var limit = isVideo ? self.data.videoSizeMb : self.data.maxSizeMb;
          if (size && size > limit * 1024 * 1024) {
            self.triggerEvent('error', {
              message: (isVideo ? '视频' : '图片') + '不能超过 ' + limit + 'MB，请重新选择'
            });
            return;
          }
          var items = self.data.items.concat([{
            path: path,
            type: isVideo ? 'VIDEO' : 'IMAGE',
            size: size,
            sortOrder: self.data.items.length
          }]);
          self.setData({ items: items });
          self.emitChange(items);
        },
        fail: function (error) {
          if (error && error.errMsg && error.errMsg.indexOf('cancel') !== -1) return;
          self.triggerEvent('error', { message: '选择媒体失败，请重试' });
        }
      });
    },
    preview: function (event) {
      var index = Number(event.currentTarget.dataset.index) || 0;
      var item = this.data.items[index];
      if (!item) return;
      if (item.type === 'VIDEO') return;
      var urls = this.data.items.filter(function (entry) { return entry.type === 'IMAGE'; })
        .map(function (entry) { return entry.path; });
      wx.previewImage({ current: item.path, urls: urls });
    },
    moveUp: function (event) {
      var index = Number(event.currentTarget.dataset.index) || 0;
      if (index <= 0 || this.data.disabled) return;
      var items = this.data.items.slice();
      var current = items[index];
      items[index] = items[index - 1];
      items[index - 1] = current;
      items = items.map(function (item, i) { return Object.assign({}, item, { sortOrder: i }); });
      this.setData({ items: items });
      this.emitChange(items);
    },
    moveDown: function (event) {
      var index = Number(event.currentTarget.dataset.index) || 0;
      if (index >= this.data.items.length - 1 || this.data.disabled) return;
      var items = this.data.items.slice();
      var current = items[index];
      items[index] = items[index + 1];
      items[index + 1] = current;
      items = items.map(function (item, i) { return Object.assign({}, item, { sortOrder: i }); });
      this.setData({ items: items });
      this.emitChange(items);
    },
    clear: function (event) {
      if (this.data.disabled) return;
      var index = Number(event.currentTarget.dataset.index) || 0;
      var item = this.data.items[index];
      if (!item) return;
      var items = this.data.items.slice();
      items.splice(index, 1);
      items = items.map(function (entry, i) { return Object.assign({}, entry, { sortOrder: i }); });
      this.setData({ items: items });
      this.emitChange(items, item.path);
    }
  }
});
