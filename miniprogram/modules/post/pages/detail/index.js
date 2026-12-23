var api = require('../../services/client');
var model = require('../../services/post-model');
var week2 = require('../../services/week2-model');

var REACTIONS = [
  { value: 'RESONATE', label: '共鸣' },
  { value: 'WARM', label: '温暖' },
  { value: 'FUNNY', label: '有趣' },
  { value: 'CHEER', label: '加油' }
];

// WXML 模板不能调用 JS 方法（如 indexOf），因此把每种回响的点亮状态
// 预计算成 reactions[].active 布尔字段，模板只做简单布尔判断。
function withReactionActive(activeList) {
  var active = Array.isArray(activeList) ? activeList : [];
  return REACTIONS.map(function (item) {
    return { value: item.value, label: item.label, active: active.indexOf(item.value) !== -1 };
  });
}

Page({
  data: {
    post: null, loading: true, error: '', commentCount: null,
    reactions: withReactionActive([]),
    myRating: 0, activeReactions: [], favorited: false,
    isMine: false, currentUserId: '', showReport: false, reportReason: '', reportTarget: 'POST',
    // 第三周：风物回链与转发到聊天
    showShare: false, shareConversations: [], shareLoading: false, shareError: '',
    // 转发目标按「好友 / 圈子」分类，用下拉框选择。
    shareTab: 'FRIEND', shareFriendOptions: [], shareCircleOptions: [],
    shareOptions: [], shareIndex: 0, shareSelectedId: '', shareSelectedLabel: ''
  },

  onLoad: function (options) {
    this._generation = 0;
    try {
      this.postId = model.parseId(options && options.id);
    } catch (error) {
      this.setData({ loading: false, error: error.message });
      return;
    }
    this.focusComments = options && options.focus === 'comments';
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
        reactions: withReactionActive(post.reactions || []),
        favorited: (post.reactions || []).indexOf('FAVORITE') !== -1,
        isMine: !!(currentUser && post.author && post.author.id === currentUser)
      });
      // 首页卡片气泡跳转：加载完成后滚动到留言区。
      if (self.focusComments) {
        self.focusComments = false;
        if (typeof wx.pageScrollTo === 'function') {
          wx.pageScrollTo({ selector: '#comments-anchor', duration: 300, offset: -20, fail: function () {} });
        }
      }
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
      self.setData({ activeReactions: list, reactions: withReactionActive(list) });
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

  // 第三周：印记关联风物时，点手账贴纸跳转共享风物墙。
  onOpenScenerySpot: function () {
    var post = this.data.post || {};
    var spotId = String(post.scenerySpotId || '');
    if (!/^[1-9]\d*$/.test(spotId)) return Promise.resolve(false);
    return Promise.resolve().then(function () { return api.openScenerySpot(spotId); })
      .catch(function (error) {
        wx.showToast({ title: error.message || '打开风物墙失败', icon: 'none' });
        return false;
      });
  },

  // 第三周：转发印记到聊天（后端 POST_CARD + refPostId）。
  // 会话按「好友(DIRECT) / 圈子(GROUP)」分成两组，弹窗内用下拉框选择。
  onShareToChat: function () {
    var self = this;
    this.setData({
      showShare: true, shareError: '', shareConversations: [], shareLoading: true,
      shareTab: 'FRIEND', shareFriendOptions: [], shareCircleOptions: [],
      shareOptions: [], shareIndex: 0, shareSelectedId: '', shareSelectedLabel: ''
    });
    var generation = this._generation;
    return api.listShareConversations().then(function (list) {
      if (generation !== self._generation) return;
      var conversations = list || [];
      var friends = [], circles = [];
      conversations.forEach(function (item) {
        var option = { id: String(item.id || ''), title: String(item.title || '聊天会话') };
        if (String(item.type || 'DIRECT').toUpperCase() === 'GROUP') circles.push(option);
        else friends.push(option);
      });
      self.setData({
        shareConversations: conversations,
        shareFriendOptions: friends,
        shareCircleOptions: circles,
        shareOptions: friends,
        shareIndex: 0,
        shareSelectedId: friends.length ? friends[0].id : '',
        shareSelectedLabel: friends.length ? friends[0].title : '',
        shareLoading: false
      });
    }).catch(function (error) {
      self.setData({ shareLoading: false, shareError: error.message || '会话列表加载失败' });
    });
  },

  // 切换「好友 / 圈子」标签，同步下拉框选项与默认选中项。
  onShareTabChange: function (event) {
    var target = event && event.currentTarget ? event.currentTarget : {};
    var tab = String((target.dataset || {}).tab || 'FRIEND').toUpperCase() === 'CIRCLE' ? 'CIRCLE' : 'FRIEND';
    var options = tab === 'CIRCLE' ? this.data.shareCircleOptions : this.data.shareFriendOptions;
    this.setData({
      shareTab: tab,
      shareOptions: options,
      shareIndex: 0,
      shareSelectedId: options.length ? options[0].id : '',
      shareSelectedLabel: options.length ? options[0].title : ''
    });
  },

  // 下拉框选中会话：event.detail.value 是选项索引。
  onShareConversationChange: function (event) {
    var index = Number((event && event.detail && event.detail.value) || 0);
    var options = this.data.shareOptions || [];
    if (!options.length) return;
    if (index < 0 || index >= options.length) index = 0;
    var selected = options[index];
    this.setData({
      shareIndex: index,
      shareSelectedId: selected.id,
      shareSelectedLabel: selected.title
    });
  },

  onCloseShare: function () {
    this.setData({ showShare: false });
  },

  onShareDialogTap: function () {},

  // 保留旧的按 id 直接转发入口（兼容既有调用与测试）。
  onPickConversation: function (event) {
    var target = event && event.currentTarget ? event.currentTarget : {};
    var conversationId = String((target.dataset || {}).id || '');
    if (!/^[1-9]\d*$/.test(conversationId)) return;
    return this.sendPostCard(conversationId);
  },

  // 下拉框选中后点「发送」转发。
  onConfirmShare: function () {
    var conversationId = String(this.data.shareSelectedId || '');
    if (!/^[1-9]\d*$/.test(conversationId)) {
      wx.showToast({ title: '请先选择一个会话', icon: 'none' });
      return;
    }
    return this.sendPostCard(conversationId);
  },

  sendPostCard: function (conversationId) {
    var self = this;
    return api.sharePostToConversation(conversationId, this.postId).then(function () {
      self.setData({ showShare: false });
      wx.showToast({ title: '已转发到聊天', icon: 'success' });
    }).catch(function (error) {
      self.setData({ shareError: error.message || '转发失败，请重试' });
      wx.showToast({ title: error.message || '转发失败', icon: 'none' });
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
