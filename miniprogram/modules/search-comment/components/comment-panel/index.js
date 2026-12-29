const api = require('../../services/client');
const week2 = require('../../../post/services/week2-model');
Component({
  properties: {
    postId: { type: String, value: '', observer: 'onPostChange' },
    postAuthorId: { type: String, value: '', observer: 'onAuthorChange' },
    currentUserId: { type: String, value: '' }
  },
  data: { items: [], total: 0, page: 0, content: '', loading: false, sending: false,
    error: '', submitError: '', hasMore: false, loaded: false,
    replyingTo: null, imageUrls: [], uploading: false },
  lifetimes: {
    attached() { this._ready = true; this.onPostChange(); },
    detached() {
      this._ready = false;
      this._generation = (this._generation || 0) + 1;
      this._submitToken = (this._submitToken || 0) + 1;
      this._uploadToken = (this._uploadToken || 0) + 1;
    }
  },
  methods: {
    openPerson(event) { return require('../../../../services/open-person')(event); },

    // WXML 不能调用 JS 方法：把平铺评论组织成「一级留言 + 灰框子回复」，
    // 并预计算头像首字、作者黄标、是否本人，模板只做布尔判断。
    threadComments(rawItems) {
      const source = [];
      (Array.isArray(rawItems) ? rawItems : []).forEach(item => {
        if (!item) return;
        source.push(item);
        // 兼容已分组数据（onAuthorChange 重算）：把子回复展平后再重建层级。
        (item.children || []).forEach(child => source.push(child));
      });
      const decorate = item => {
        const author = item.author || {};
        const nickname = typeof author.nickname === 'string' ? author.nickname.trim() : '';
        const authorId = String(author.id || '');
        const selfId = String(this.data.currentUserId || '');
        return Object.assign({}, item, {
          avatarInitial: nickname ? nickname.charAt(0) : '光',
          isOwn: !!(authorId && selfId && authorId === selfId),
          children: []
        });
      };
      const postAuthorId = String(this.data.postAuthorId || '');
      const decorated = source.map(item => {
        const entry = decorate(item);
        entry.isAuthor = !!(postAuthorId && String(entry.author.id || '') === postAuthorId);
        return entry;
      });
      const byId = {};
      decorated.forEach(item => { byId[String(item.id)] = item; });
      const roots = [];
      decorated.forEach(item => {
        const parentId = String(item.parentCommentId || '');
        const parent = parentId && byId[parentId];
        if (parent && parent !== item) parent.children.push(item);
        else roots.push(item);
      });
      return roots;
    },
    onAuthorChange() {
      if (!this.data.items || !this.data.items.length) return;
      this.setData({ items: this.threadComments(this.data.items) });
    },
    onPostChange() {
      if (!this._ready) return;
      this._submitToken = (this._submitToken || 0) + 1;
      this._uploadToken = (this._uploadToken || 0) + 1;
      this.setData({ content: '', imageUrls: [], uploading: false, sending: false, submitError: '' });
      return this.refresh();
    },
    refresh() {
      this._generation = (this._generation || 0) + 1;
      this.setData({ items: [], total: 0, page: 0, hasMore: false, error: '', loading: false, loaded: false });
      this.triggerEvent('countchange', { total: 0, loaded: false });
      if (this.data.postId) return this.fetchPage(1, this._generation);
    },
    async fetchPage(page, generation) {
      this._retryPage = page;
      this.setData({ loading: true, error: '' });
      try {
        const result = await api.comments(this.data.postId, page);
        if (generation !== this._generation) return;
        // 分页期间有新评论时，offset 可能重叠；按 ID 去重。
        const merged = page === 1 ? result.items : this.data.items.concat(result.items);
        const rawItems = merged.filter((item, index) => merged.findIndex(other => other.id === item.id) === index);
        // 兼容旧测试 stub：week2 未注入时保留原始评论结构。
        const normalized = typeof week2.normalizeComments === 'function'
          ? week2.normalizeComments(rawItems)
          : rawItems;
        const items = this.threadComments(normalized);
        this.setData({ items, total: result.total, page, loaded: true, hasMore: page * result.pageSize < result.total });
        this.triggerEvent('countchange', { total: result.total, loaded: true });
      } catch (error) {
        if (generation === this._generation) this.setData({ error: error.message });
      } finally {
        if (generation === this._generation) this.setData({ loading: false });
      }
    },
    onInput(event) { this.setData({ content: event.detail.value, submitError: '' }); },
    chooseImages() {
      if(this.data.uploading || this.data.sending || this.data.imageUrls.length>=3)return;
      const postId=this.data.postId;
      // 上传属于当前编辑态，与评论列表刷新（_generation）解耦；
      // 上传期间删除其他评论触发 refresh() 时，不应中断上传或把 uploading 卡在 true。
      const uploadToken = this._uploadToken = (this._uploadToken || 0) + 1;
      const active = () => this._ready && this.data.postId === postId && uploadToken === this._uploadToken;
      wx.chooseMedia({count:3-this.data.imageUrls.length,mediaType:['image'],sizeType:['compressed'],success:async res=>{
        if (!active() || this.data.uploading || this.data.sending) return;
        this.setData({uploading:true,submitError:''});
        try { for(const file of res.tempFiles){if(file.size>5*1024*1024)throw new Error('每张图片最大 5MB');const url=await api.uploadImage(file.tempFilePath);if(!active())return;this.setData({imageUrls:this.data.imageUrls.concat(url)});} }
        catch(error){if(active())this.setData({submitError:error.message});}
        finally{if(active())this.setData({uploading:false});}
      }});
    },
    removeImage(event){if(this.data.sending||this.data.uploading)return;const index=Number(event.currentTarget.dataset.index);this.setData({imageUrls:this.data.imageUrls.filter((_,i)=>i!==index)});},
    previewImage(event){const url=event.currentTarget.dataset.url;if(url)return require('../../../../services/cloud-images').preview({current:url,urls:[url]});},
    onMore() {
      if (!this.data.loading && this.data.hasMore) return this.fetchPage(this.data.page + 1, this._generation);
    },
    onRetry() { if (!this.data.loading) return this.fetchPage(this._retryPage || 1, this._generation); },
    async onSubmit() {
      if (this.data.sending || this.data.uploading || !this.data.postId) return;
      const content = this.data.content.trim();
      if ((!content && !this.data.imageUrls.length) || content.length > 500) { this.setData({ submitError: '请输入 1–500 个字符或添加图片' }); return; }
      const postId = this.data.postId;
      const submitToken = this._submitToken = (this._submitToken || 0) + 1;
      this.setData({ sending: true, submitError: '' });
      try {
        const replyTo = this.data.replyingTo;
        if (replyTo) {
          await api.reply(postId, content, replyTo.id, replyTo.authorId, this.data.imageUrls);
        } else {
          await api.publish(postId, content, this.data.imageUrls);
        }
        if (submitToken !== this._submitToken || postId !== this.data.postId) return;
        this.setData({ content: '', imageUrls: [], replyingTo: null });
        this.triggerEvent('submitted', { postId });
        wx.showToast({ title: '评论已送达', icon: 'success' });
        await this.refresh();
      } catch (error) {
        if (submitToken === this._submitToken && postId === this.data.postId) this.setData({ submitError: error.message });
      } finally {
        if (submitToken === this._submitToken) this.setData({ sending: false });
      }
    },
    // 点击留言正文或灰框回复：灰框子回复用其一级父评论 id 作为 parentId（后端只接受一级评论），
    // replyToUserId 仍指向被回复者本人，保证通知与「回复 @某人」正确。
    onReply(event) {
      const dataset = event.currentTarget.dataset || {};
      const clickedId = String(dataset.id || '');
      const clickedName = dataset.name || '';
      const clickedAuthorId = String(dataset.authorId || '');
      let target = null;
      let parent = null;
      (this.data.items || []).forEach(entry => {
        if (entry.id === clickedId) { target = entry; parent = entry; }
        (entry.children || []).forEach(child => {
          if (child.id === clickedId) { target = child; parent = entry; }
        });
      });
      if (!target || !parent) return;
      this.setData({
        replyingTo: {
          id: parent.id,
          authorId: clickedAuthorId || target.author.id,
          name: clickedName || target.author.nickname
        },
        content: '', submitError: ''
      });
    },
    onCancelReply() {
      this.setData({ replyingTo: null, submitError: '' });
    },
    async onDeleteComment(event) {
      if (this.data.sending) return;
      const commentId = String((event.currentTarget.dataset || {}).id || '');
      if (!commentId) return;
      const generation = this._generation;
      const self = this;
      wx.showModal({
        title: '删除评论',
        content: '确认删除这条评论吗？',
        confirmColor: '#c0392b',
        success(res) {
          if (!res.confirm) return;
          api.deleteComment(commentId).then(() => {
            if (generation === self._generation) {
              wx.showToast({ title: '已删除', icon: 'success' });
              return self.refresh();
            }
          }).catch(error => wx.showToast({ title: error.message, icon: 'none' }));
        }
      });
    },
    onReportComment(event) {
      const commentId = String((event.currentTarget.dataset || {}).id || '');
      if (commentId) this.triggerEvent('report', { commentId });
    }
  }
});
