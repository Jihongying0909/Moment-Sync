// 发起群聊（郑凯柔 · 第二周「消息」模块）：勾选好友 → POST /api/chats/conversations {type:GROUP,name,memberIds}。

const { getServices } = require('../../../../app');

function normalizeFriends(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

Page({
    openPerson: require('../../../../services/open-person'),

  data: {
    groupName: '校园群聊',
    friends: [], filterText:'',
    selectedIds: [],
    loading: false,
    submitting: false,
    error: ''
  },

  onLoad() {
    return this.loadFriends();
  },

  onShow() {
    if (this.data.friends.length === 0 && !this.data.loading) {
      this.loadFriends();
    }
  },

  async loadFriends() {
    const { auth, http } = getServices();
    if (!auth.isAuthenticated()) {
      this.setData({ friends: [], error: '' });
      return;
    }
    this.setData({ loading: true, error: '' });
    try {
      const res = await http.request({ path: '/friends?page=1&pageSize=50', method: 'GET' });
      const friends = (res && (res.hasMore || res.total>50) ? await require('../../more-friends')(http,res) : normalizeFriends(res)).map((item) => ({
        id: String(item.id || item.userId || ''),
        nickname: String(item.nickname || '校园同学'),
        avatarUrl: String(item.avatarUrl || ''),
        selected: false
      })).filter((item) => item.id);
      this.setData({ friends });
    } catch (err) {
      this.setData({ error: (err && err.message) || '好友列表加载失败' });
    } finally {
      this.setData({ loading: false });
    }
  },

  filterFriends(event){
    const filterText=event.detail.value;
    const key=filterText.trim().toLowerCase();
    this.setData({filterText,friends:this.data.friends.map(f=>({...f,hidden:!(f.nickname.toLowerCase().includes(key)||f.id.includes(key))}))});
  },
  toggleFriend(event) {
    const id = String((event.currentTarget.dataset || {}).id || '');
    if (!id) return;
    if(!this.data.selectedIds.includes(id) && this.data.selectedIds.length>=49){
      return wx.showToast({title:'群聊最多 50 人',icon:'none'});
    }
    const friends = this.data.friends.map((f) => (
      f.id === id ? Object.assign({}, f, { selected: !f.selected }) : f
    ));
    this.setData({
      friends,
      selectedIds: friends.filter((f) => f.selected).map((f) => f.id)
    });
  },

  onNameInput(event) {
    this.setData({ groupName: event.detail.value });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    const name = String(this.data.groupName || '').trim();
    const memberIds = this.data.selectedIds.slice();

    if (!name) {
      wx.showToast({ title: '请填写群名称', icon: 'none' });
      return;
    }
    if (memberIds.length < 1) {
      wx.showToast({ title: '请至少选择 1 位好友', icon: 'none' });
      return;
    }
    if (memberIds.length > 49) {
      wx.showToast({ title: '群聊最多 49 位好友', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    const { http, auth } = getServices();
    try {
      const res = await http.request({
        path: '/chats/conversations',
        method: 'POST',
        data: { type: 'GROUP', name, memberIds }
      });
      const conversationId = String((res && (res.id || res.conversationId)) || '');
      if (!conversationId) throw new Error('创建成功但未返回会话');
      const ownerId = String((auth.getUser() || {}).id || '');
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '群聊已创建', icon: 'success' });
      }
      const url = `/modules/chat/pages/room/index?id=${conversationId}`
        + `&type=GROUP&name=${encodeURIComponent(name)}&ownerId=${encodeURIComponent(ownerId)}`;
      wx.redirectTo({ url, fail: () => wx.navigateTo({ url }) });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '创建群聊失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
