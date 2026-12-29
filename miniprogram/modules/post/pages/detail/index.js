var api = require('../../services/client');
var model = require('../../services/post-model');
var week2 = require('../../services/week2-model');

var REACTIONS = [
  { value: 'RESONATE', label: '点赞' },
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
    openPerson: require('../../../../services/open-person'),

  data: {
    photoIndex: 0, post: null, loading: true, error: '', commentCount: null,
    reactions: withReactionActive([]),
    myRating: 0, activeReactions: [], favorited: false,
    isMine: false, currentUserId: '', showReport: false, reportReason: '', reportTarget: 'POST',
    // 第三周：风物回链与转发到聊天
    shareSending:false, shareRange:[], showShare: false, shareConversations: [], shareLoading: false, shareError: '',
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

  load: function (quiet) {
    var self = this;
    var generation = this._generation;
    var channel = quiet === true ? '_statsRequest' : '_detailRequest';
    var request = this[channel] = (this[channel] || 0) + 1;
    var ratingVersion = this._ratingVersion;
    var preserve = !!this.data.post;
    if (quiet !== true) this.setData({ loading: !preserve, error: '' });
    // 兼容第一周 stub：无 getPostV2 时回落 getPost 并做第二周字段补全。
    var getter = typeof api.getPostV2 === 'function' ? api.getPostV2 : api.getPost;
    return getter(this.postId).then(function (raw) {
      var post = raw && raw.media ? raw : week2.normalizePost(raw);
      return post;
    }).then(function (post) {
      if (generation !== self._generation || request !== self[channel]) return;
      if (quiet === true) {
        self.setData({'post.ratingAvg':post.ratingAvg,'post.ratingCount':post.ratingCount});
        return;
      }
      // A rating committed after this snapshot began takes precedence.
      if (ratingVersion !== self._ratingVersion && self.data.post) {
        post = Object.assign({}, post, {myRating:self.data.myRating,
          ratingAvg:self.data.post.ratingAvg, ratingCount:self.data.post.ratingCount});
      }
      var currentUser = self.currentUserId();
      self.setData({
        currentUserId: currentUser,
        post: post,
        photoIndex: Math.min(self.data.photoIndex || 0, Math.max(0, (post.imageUrls || []).length - 1)),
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
      if (generation !== self._generation || request !== self[channel]) return;
      if (quiet === true) return wx.showToast({title:'评分已保存，统计稍后刷新',icon:'none'});
      if (preserve) return wx.showToast({title:'刷新失败，已保留原内容',icon:'none'});
      self.setData({ error: error.message, loading: false });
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

  onPhotoChange: function (event) {
    this.setData({photoIndex: event.detail.current});
  },
  jumpComments: function () {
    wx.pageScrollTo({selector:'#comments-anchor',duration:250});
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
    if (this._rating) return;
    this._rating = true;
    var generation = this._generation;
    var value = Number(event.currentTarget.dataset.value);
    return api.ratePost(this.postId, value).then(function () {
      if (generation !== self._generation) return;
      self._ratingVersion = (self._ratingVersion || 0) + 1;
      self.setData({ myRating: value });
      wx.showToast({ title: '评分已记录', icon: 'success' });
      return self.load(true);
    }).catch(function (error) {
      if (generation !== self._generation) return;
      wx.showToast({ title: error.message, icon: 'none' });
    }).finally(function () { self._rating = false; });
  },

  onReaction: function (event) {
    var self = this;
    var type = week2.reactionType(event.currentTarget.dataset.type);
    if(this._reacting)return;
    this._reacting=true;
    var active = this.data.activeReactions.indexOf(type) !== -1;
    return api.toggleReaction(this.postId, type, active).then(function () {
      var list = self.data.activeReactions.slice();
      if (active) list = list.filter(function (item) { return item !== type; });
      else list.push(type);
      if(type==='RESONATE')self.setData({'post.likeCount':Math.max(0,(self.data.post.likeCount||0)+(active?-1:1))});
      self.setData({ activeReactions: list, reactions: withReactionActive(list) });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }).finally(function(){self._reacting=false;});
  },

  onFavorite: function () {
    var self = this;
    if (this._savingFavorite) return;
    this._savingFavorite = true;
    var active = this.data.favorited;
    return api.toggleReaction(this.postId, 'FAVORITE', active).then(function () {
      self.setData({ favorited: !active });
      wx.showToast({ title: active ? '已取消收藏' : '已收藏', icon: 'none' });
    }).catch(function (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }).finally(function () { self._savingFavorite = false; });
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
  resetShareChoice(tab, options) {
    this.setData({
      shareTab:tab, shareOptions:options, shareRange:[{title:'请选择收件人'}].concat(options),
      shareIndex:0, shareSelectedId:'', shareSelectedLabel:'', shareError:''
    });
  },

  async onShareToChat() {
    if (this.data.shareSending) return;
    const token = this._shareToken = {};
    const generation = this._generation;
    this.resetShareChoice('FRIEND', []);
    this.setData({showShare:true, shareConversations:[], shareLoading:true,
      shareFriendOptions:[],shareCircleOptions:[]});
    try {
      const list = await api.listShareConversations();
      if (token !== this._shareToken || generation !== this._generation) return;
      const rooms = (list || []).filter(r=>r && !r.readOnly && /^[1-9]\d*$/.test(r.id));
      const friends = rooms.filter(r=>r.type!=='GROUP');
      const groups = rooms.filter(r=>r.type==='GROUP');
      this.setData({shareConversations:rooms,shareFriendOptions:friends,shareCircleOptions:groups,shareLoading:false});
      this.resetShareChoice('FRIEND', friends);
    } catch(error) {
      if (token===this._shareToken && generation===this._generation)
        this.setData({shareLoading:false,shareError:error.message || '会话列表加载失败'});
    }
  },

  onShareTabChange(event) {
    if (this.data.shareSending || this.data.shareLoading) return;
    const group = event.currentTarget.dataset.tab==='CIRCLE';
    this.resetShareChoice(group?'CIRCLE':'FRIEND',group?this.data.shareCircleOptions:this.data.shareFriendOptions);
  },

  onShareConversationChange(event) {
    if (this.data.shareSending || this.data.shareLoading) return;
    const index=Number(event.detail.value);
    const room=this.data.shareOptions[index-1];
    this.setData({shareIndex:room?index:0,shareSelectedId:room?String(room.id):'',
      shareSelectedLabel:room?room.title:'',shareError:''});
  },

  onCloseShare() {
    if (this.data.shareSending) return;
    this._shareToken=null;
    this.setData({showShare:false});
  },

  onShareDialogTap() {},

  onConfirmShare() {
    return this.sendPostCard(this.data.shareSelectedId);
  },

  async sendPostCard(id) {
    const d=this.data;
    if (!d.showShare || d.shareSending || d.shareLoading) return;
    const room=d.shareOptions[d.shareIndex-1];
    if (!room || !id || String(room.id)!==id || d.shareSelectedId!==id)
      return wx.showToast({title:'请先选择收件人', icon:'none'});
    const generation=this._generation;
    this.setData({shareSending:true,shareError:''});
    try {
      await api.sharePostToConversation(id,this.postId);
      if (generation!==this._generation) return;
      this.setData({showShare:false,shareSending:false,shareSelectedId:'',shareSelectedLabel:''});
      wx.showToast({title:'已转发给 '+room.title, icon:'none'});
    } catch(error) {
      if (generation===this._generation) this.setData({shareSending:false,shareError:error.message || '转发失败，请重试'});
    }
  },

  onShareAppMessage: function () {
    var post = this.data.post || {};
    return {
      title: post.title || '拾光同频',
      path: '/modules/post/pages/detail/index?id=' + this.postId
    };
  }
});
