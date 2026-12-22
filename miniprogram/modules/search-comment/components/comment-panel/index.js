const api = require('../../services/client');
const week2 = require('../../../post/services/week2-model');
Component({
  properties: {
    postId: { type: String, value: '', observer: 'onPostChange' },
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
    }
  },
  methods: {
    onPostChange() {
      if (!this._ready) return;
      this._submitToken = (this._submitToken || 0) + 1;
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
        const items = typeof week2.normalizeComments === 'function'
          ? week2.normalizeComments(rawItems)
          : rawItems;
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
      const generation=this._generation;
      const active = () => this._ready && this.data.postId === postId && generation === this._generation;
      wx.chooseMedia({count:3-this.data.imageUrls.length,mediaType:['image'],sizeType:['compressed'],success:async res=>{
        if (!active() || this.data.uploading || this.data.sending) return;
        this.setData({uploading:true,submitError:''});
        try { for(const file of res.tempFiles){if(file.size>5*1024*1024)throw new Error('每张图片最大 5MB');const url=await api.uploadImage(file.tempFilePath);if(!this._ready||this.data.postId!==postId||generation!==this._generation)return;this.setData({imageUrls:this.data.imageUrls.concat(url)});} }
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
      const generation = this._generation;
      const submitToken = this._submitToken = (this._submitToken || 0) + 1;
      this.setData({ sending: true, submitError: '' });
      try {
        const replyTo = this.data.replyingTo;
        if (replyTo) {
          await api.reply(postId, content, replyTo.id, replyTo.authorId, this.data.imageUrls);
        } else {
          await api.publish(postId, content, this.data.imageUrls);
        }
        if (postId !== this.data.postId || generation !== this._generation) return;
        this.setData({ content: '', imageUrls: [], replyingTo: null });
        this.triggerEvent('submitted', { postId });
        wx.showToast({ title: '评论已送达', icon: 'success' });
        await this.refresh();
      } catch (error) {
        if (postId === this.data.postId && generation === this._generation) this.setData({ submitError: error.message });
      } finally {
        if (submitToken === this._submitToken) this.setData({ sending: false });
      }
    },
    onReply(event) {
      const dataset = event.currentTarget.dataset || {};
      const item = (this.data.items || []).find(entry => entry.id === String(dataset.id || ''));
      if (!item || item.parentCommentId) return;
      this.setData({
        replyingTo: { id: item.id, authorId: item.author.id, name: item.author.nickname },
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
