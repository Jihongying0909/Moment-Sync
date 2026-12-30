const memoryApi = require('../../services/client');

Page({
    openPerson: require('../../../../services/open-person'),

  toggleManagement() {
    if (this.data.busyAction) return
    this.setData({ managing: !this.data.managing, postPanelOpen: false, friendPanelOpen: false })
  },
  data: {
    managing: false,
    storyId: '',
    story: null, reading:false, leaf:0, turning:false, reverse:false,
    loading: false,
    error: '',
    // 邀请好友共建面板
    friendPanelOpen: false,
    friends: [],
    friendsLoading: false,
    friendsError: '',
    // 添加印记到故事集面板
    postPanelOpen: false,
    candidatePosts: [],
    postsLoading: false,
    postsError: '',
    busyAction: false
  },

  toggleReading(){
    this.setData({reading:!this.data.reading,turning:false});
  },
  flip(e){
    const step=Number(e.currentTarget.dataset.step);
    const next=this.data.leaf+step;
    if(this.data.turning||!this.data.story.posts[next])return;
    this.bookmark(next);this.setData({leaf:next,reverse:step<0,turning:true});
    clearTimeout(this.flipTimer);
    this.flipTimer=setTimeout(()=>this.finishFlip(),1180);
  },
  bookmark(leaf){
    const post=this.data.story.posts[leaf]
    if(post)try{wx.setStorageSync('bookmark:'+this.data.storyId,String(post.id))}catch(e){}
  },
  finishFlip(){clearTimeout(this.flipTimer);this.setData({turning:false});},
  swipe(e){
    const leaf=e.detail.current;this.bookmark(leaf);
    if(leaf!==this.data.leaf)this.setData({leaf,reverse:leaf<this.data.leaf});
  },
  onUnload(){clearTimeout(this.flipTimer);},
  onLoad(options) {
    const id = options && options.id ? String(options.id) : '';
    this.setData({ storyId: id });
  },

  onShow() {
    if (this.data.storyId) {
      this.loadStory();
    } else {
      this.setData({ error: '故事集 ID 无效' });
    }
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadStory()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  loadStory() {
    this.setData({ loading: true, error: '' });
    return memoryApi.getStory(this.data.storyId)
      .then((story) => {
        let saved
        try{saved=wx.getStorageSync('bookmark:'+this.data.storyId)}catch(e){}
        const leaf=Math.max(0,(story.posts||[]).findIndex(p=>String(p.id)===saved))
        this.setData({ story, leaf, reading:false, turning:false });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载故事集详情失败' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onEditStory() {
    if (!this.data.storyId) return;
    return memoryApi.openStoryEditor(this.data.storyId);
  },

  onDeleteStory() {
    const self = this;
    if (!this.data.storyId || this.data.busyAction) return;
    if (typeof wx !== 'undefined' && wx.showModal) {
      wx.showModal({
        title: '删除故事集',
        content: '删除故事集不会删除里面的原始印记，确认删除吗？',
        confirmColor: '#9e3d2b',
        success(res) {
          if (res.confirm) self.performDelete();
        }
      });
    } else {
      this.performDelete();
    }
  },

  performDelete() {
    this.setData({ busyAction: true });
    return memoryApi.deleteStory(this.data.storyId)
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已删除故事集', icon: 'success' });
        }
        if (typeof wx !== 'undefined' && wx.navigateBack) {
          wx.navigateBack({ delta: 1 });
        }
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ busyAction: false });
      });
  },

  onToggleFriendPanel() {
    const next = !this.data.friendPanelOpen;
    this.setData({ friendPanelOpen: next, postPanelOpen: false });
    if (next) {
      this.loadFriends();
    }
  },

  loadFriends() {
    this.setData({ friendsLoading: true, friendsError: '' });
    return memoryApi.listFriends()
      .then((friends) => {
        const existingIds = new Set(
          ((this.data.story && this.data.story.collaborators) || []).map((c) => c.userId)
        );
        this.setData({
          friends: friends.map((f) => Object.assign({}, f, { joined: existingIds.has(f.userId) }))
        });
      })
      .catch((err) => {
        this.setData({ friendsError: (err && err.message) || '加载好友列表失败' });
      })
      .finally(() => {
        this.setData({ friendsLoading: false });
      });
  },

  onAddCollaborator(event) {
    const userId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.userid;
    if (!userId || this.data.busyAction) return;
    this.setData({ busyAction: true });
    return memoryApi.addCollaborator(this.data.storyId, userId)
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已邀请好友共建', icon: 'success' });
        }
        return this.loadStory().then(() => this.loadFriends());
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '邀请失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ busyAction: false });
      });
  },

  onRemoveCollaborator(event) {
    const userId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.userid;
    if (!userId || this.data.busyAction) return;
    this.setData({ busyAction: true });
    return memoryApi.removeCollaborator(this.data.storyId, userId)
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已移出协作者', icon: 'none' });
        }
        return this.loadStory();
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '移除失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ busyAction: false });
      });
  },

  onTogglePostPanel() {
    const next = !this.data.postPanelOpen;
    this.setData({ postPanelOpen: next, friendPanelOpen: false });
    if (next) {
      this.loadCandidatePosts();
    }
  },

  loadCandidatePosts() {
    this.setData({ postsLoading: true, postsError: '' });
    return memoryApi.listMyRecentPosts()
      .then((posts) => {
        const existingIds = new Set(((this.data.story && this.data.story.posts) || []).map((p) => p.id));
        this.setData({
          candidatePosts: posts.map((p) => Object.assign({}, p, { added: existingIds.has(p.id) }))
        });
      })
      .catch((err) => {
        this.setData({ postsError: (err && err.message) || '加载个人印记列表失败' });
      })
      .finally(() => {
        this.setData({ postsLoading: false });
      });
  },

  onAddPostToStory(event) {
    const postId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.postid;
    if (!postId || this.data.busyAction) return;
    const nextSort = ((this.data.story && this.data.story.posts) || []).length + 1;
    this.setData({ busyAction: true });
    return memoryApi.addStoryPost(this.data.storyId, postId, nextSort)
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已收录进故事集', icon: 'success' });
        }
        return this.loadStory().then(() => this.loadCandidatePosts());
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '收录失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ busyAction: false });
      });
  },

  onMoveStoryPost(event) {
    const { postid, step } = event.currentTarget.dataset;
    if (this.data.busyAction || !this.data.story?.canEditPosts) return;
    const index = this.data.story.posts.findIndex(post => post.id === postid);
    const target = index + Number(step);
    if (index < 0 || target < 0 || target >= this.data.story.posts.length) return;
    this.setData({ busyAction: true });
    return memoryApi.addStoryPost(this.data.storyId, postid, target)
      .then(() => this.loadStory())
      .catch(err => wx.showToast({ title: err.message || '排序失败', icon: 'none' }))
      .finally(() => this.setData({ busyAction: false }));
  },

  onRemovePostFromStory(event) {
    const postId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.postid;
    if (!postId || this.data.busyAction) return;
    this.setData({ busyAction: true });
    return memoryApi.removeStoryPost(this.data.storyId, postId)
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已移出故事集', icon: 'none' });
        }
        return this.loadStory();
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '移出失败', icon: 'none' });
        }
      })
      .finally(() => {
        this.setData({ busyAction: false });
      });
  },

  onOpenPost(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(memoryApi.openPost(id)).catch(() => {});
  }
});
