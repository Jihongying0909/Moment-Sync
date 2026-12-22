var api = require('../../services/client');
var model = require('../../services/post-model');
var week2 = require('../../services/week2-model');

var REACTIONS = [
  { value: 'RESONATE', label: '共鸣' },
  { value: 'WARM', label: '温暖' },
  { value: 'FUNNY', label: '有趣' },
  { value: 'CHEER', label: '加油' }
];

Page({
  data: {
    post: null, loading: true, error: '', commentCount: null,
    reactions: REACTIONS,
    myRating: 0, activeReactions: [], favorited: false,
    isMine: false, currentUserId: '', showReport: false, reportReason: '', reportTarget: 'POST'
  },

  onLoad: function (options) {
    this._generation = 0;
    try {
      this.postId = model.parseId(options && options.id);
    } catch (error) {
      this.setData({ loading: false, error: error.message });
      return;
    }
    this.load();
  },

  onUnload: function () {
    this._generation += 1;
  },

  load: function () {
    var self = this;
    var generation = this._generation;
    this.setData({ loading: true, error: '' });
    // 兼容第一周 stub：无 getPostV2 时回落 getPost 并做第二周字段补全。
    var getter = typeof api.getPostV2 === 'function' ? api.getPostV2 : api.getPost;
    return getter(this.postId).then(function (raw) {
      var post = raw && raw.media ? raw : week2.normalizePost(raw);
      return post;
    }).then(function (post) {
      if (generation !== self._generation) return;
      var currentUser = self.currentUserId();
      self.setData({
        currentUserId: currentUser,
        post: post,
        commentCount: post.commentCount,
        loading: false,
        myRating: post.myRating || 0,
        activeReactions: post.reactions || [],
        favorited: (post.reactions || []).indexOf('FAVORITE') !== -1,
        isMine: !!(currentUser && post.author && post.author.id === currentUser)
      });
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ error: error.message, loading: false });
    });
  },

  currentUserId: function () {
    try {
      var profile = wx.getStorageSync('moment_sync_user');
      return profile && profile.id ? String(profile.id) : '';
    } catch (error) { return ''; }
  },

  onRetry: function () {
    if (this.data.loading || !this.postId) return;
    return this.load();
  },

  onPullDownRefresh: function () {
    var comments = typeof this.selectComponent === 'function' ? this.selectComponent('#comments') : null;
    var refreshComments = comments && typeof comments.refresh === 'function' ? comments.refresh() : Promise.resolve();
    return Promise.all([this.load(), refreshComments]).then(function () { wx.stopPullDownRefresh(); });
  },

  onCommentCountChange: function (event) {
    var detail = event.detail || {};
    if (detail.loaded) this.setData({ commentCount: detail.total });
  },

  onMediaTap: function (event) {
    var post = this.data.post || {};
    var urls = (post.imageUrls || []).slice();
    if (!urls.length) return;
    var index = Number(event.currentTarget.dataset.index) || 0;
    require('../../../../services/cloud-images').preview({ current: urls[index] || urls[0], urls: urls });
  },

  onRate: function (event) {
    var self = this;
    var value = Number(event.currentTarget.dataset.value);
    return api.ratePost(this.postId, value).then(function () {
      self.setData({ myRating: value });
      wx.showToast({ title: '评分已记录', icon: 'success' });
      return self.load();
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    });
  },

  onReaction: function (event) {
    var self = this;
    var type = week2.reactionType(event.currentTarget.dataset.type);
    var active = this.data.activeReactions.indexOf(type) !== -1;
    return api.toggleReaction(this.postId, type, active).then(function () {
      var list = self.data.activeReactions.slice();
      if (active) list = list.filter(function (item) { return item !== type; });
      else list.push(type);
      self.setData({ activeReactions: list });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    });
  },

  onFavorite: function () {
    var self = this;
    var active = this.data.favorited;
    return api.toggleReaction(this.postId, 'FAVORITE', active).then(function () {
      self.setData({ favorited: !active });
      wx.showToast({ title: active ? '已取消收藏' : '已收藏', icon: 'none' });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    });
  },

  onReport: function () {
    this.setData({ showReport: true, reportReason: '', reportTarget: 'POST' });
  },

  onReportReasonInput: function (event) {
    this.setData({ reportReason: event.detail.value || '' });
  },

  // 弹窗容器用 catchtap 阻止冒泡到遮罩的 bindtap，避免点输入框/按钮时误关闭弹窗。
  onReportDialogTap: function () {},

  onReportCancel: function () {
    this.setData({ showReport: false });
  },

  onReportSubmit: function () {
    var self = this;
    var isComment = this.data.reportTarget === 'COMMENT';
    var targetId = isComment ? this.data.reportCommentId : this.postId;
    return api.submitReport(this.data.reportTarget, targetId, this.data.reportReason).then(function () {
      self.setData({ showReport: false });
      wx.showToast({ title: '举报已提交', icon: 'success' });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    });
  },

  onReportComment: function (event) {
    var commentId = event.detail && event.detail.commentId;
    if (!commentId) return;
    this.setData({ showReport: true, reportReason: '', reportTarget: 'COMMENT', reportCommentId: String(commentId) });
  },

  onEdit: function () {
    Promise.resolve().then(function () {
      return wx.navigateTo({ url: '/modules/post/pages/publish/index?id=' + this.postId });
    }.bind(this)).catch(function (error) {
      wx.showToast({ title: error.message || '打开编辑页失败', icon: 'none' });
    });
  },

  onDelete: function () {
    var self = this;
    wx.showModal({
      title: '删除印记',
      content: '删除后不可恢复，确认删除这条印记吗？',
      confirmText: '确认删除',
      confirmColor: '#c0392b',
      success: function (res) {
        if (!res.confirm) return;
        api.deletePost(self.postId).then(function () {
          wx.showToast({ title: '已删除', icon: 'success' });
          Promise.resolve().then(function () { return api.openHome(); }).catch(function () {});
        }).catch(function (error) {
          wx.showToast({ title: error.message, icon: 'none' });
        });
      }
    });
  },

  onShareAppMessage: function () {
    var post = this.data.post || {};
    return {
      title: post.title || '拾光同频',
      path: '/modules/post/pages/detail/index?id=' + this.postId
    };
  }
});
