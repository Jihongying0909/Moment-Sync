const social = require('../../services/client');
const { getServices } = require('../../../../app');

Page({
  data: {
    id: '', detail: null, owner: false, loading: true, error: '',
    note: '', joining: false, draft: '', posting: false, opening: false,
    messages: [], messagePage: 0, moreMessages: false, loadingMessages: false, messageError: ''
  },

  onLoad(options) {
    this.setData({ id: String(options.id) });
    return Promise.all([this.load(), this.loadMessages(1)]);
  },

  async load() {
    try {
      const detail = await social.getBuddy(this.data.id);
      // 报名名单仅向发起者返回，空名单也表示当前用户是发起者。
      this.setData({ detail, owner: Array.isArray(detail.signups), error: '' });
    } catch (err) {
      this.setData({ error: err.message });
    } finally {
      this.setData({ loading: false });
    }
  },

  setField(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value });
  },

  async signup() {
    if (this.data.joining || this.data.detail.joined) return;
    this.setData({ joining: true });
    try {
      await social.signupBuddy(this.data.id, this.data.note.trim());
      wx.showToast({ title: '报名成功', icon: 'success' });
      await this.load();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ joining: false });
    }
  },

  async loadMessages(page) {
    this.setData({ loadingMessages: true, messageError: '' });
    try {
      const rows = await social.listBuddyMessages(this.data.id, page);
      const previous = page === 1 ? [] : this.data.messages;
      const seen = new Set(previous.map(row => row.id));
      this.setData({
        messages: previous.concat(rows.filter(row => !seen.has(row.id))),
        messagePage: page, moreMessages: rows.length === 20
      });
    } catch (err) {
      this.setData({ messageError: err.message });
    } finally {
      this.setData({ loadingMessages: false });
    }
  },

  loadMoreMessages() {
    if (!this.data.loadingMessages && !this.data.posting) return this.loadMessages(this.data.messagePage + 1);
  },

  async sendMessage() {
    const content = this.data.draft.trim();
    if (!content || this.data.posting || this.data.loadingMessages) return;
    this.setData({ posting: true });
    try {
      await social.postBuddyMessage(this.data.id, content);
      this.setData({ draft: '', messages: [], messagePage: 0 });
      await this.loadMessages(1);
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ posting: false });
    }
  },

  async openChat() {
    if (this.data.opening) return;
    this.setData({ opening: true });
    try {
      const chat = this.data.owner ? await social.openBuddyGroup(this.data.id) : await social.openBuddyDirect(this.data.id);
      const opened = await getServices().router.openChatRoom(chat.conversationId || chat.id);
      if (!opened) throw new Error('无法打开会话');
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ opening: false });
    }
  }
});
