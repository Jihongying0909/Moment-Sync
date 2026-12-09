// 账号与好友关系页（郑凯柔 · 第二周「账号/关系」模块）。
// 四页签：好友 / 申请 / 关注 / 粉丝；支持通过审批、解除好友、关注与取关、发起私聊。

const { getServices } = require('../../app');

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

// 粉絲列表接口只回 id/nickname/avatarUrl，不含「我是否已回關」；
// 改由「我的關注列表」建立 ID 集合來判斷按鈕狀態。
async function loadFollowingIdSet(http, myId) {
  const ids = new Set();
  if (!myId) return ids;
  const pageSize = 50;
  for (let page = 1; page <= 100; page += 1) {
    const res = await http.request({
      path: `/users/${myId}/following?page=${page}&pageSize=${pageSize}`,
      method: 'GET'
    });
    const items = normalizeList(res);
    items.forEach((u) => ids.add(String(u.id || u.userId || '')));
    const total = Number(res && res.total);
    if (!items.length || !Number.isFinite(total) || ids.size >= total) break;
  }
  return ids;
}

Page({
  data: {
    activeTab: 'friends',
    friendsList: [],
    requestsList: [],
    followingList: [],
    followersList: [],
    loading: false,
    error: ''
  },

  onLoad(options) {
    const tab = (options && options.tab) || '';
    if (['friends', 'requests', 'following', 'followers'].includes(tab)) {
      this.setData({ activeTab: tab });
    }
  },

  onShow() {
    this.loadData();
  },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab }, () => {
      this.loadData();
    });
  },

  async loadData() {
    this.setData({ loading: true, error: '' });
    const { http, auth } = getServices();
    const myId = String(((auth.getUser() || {}).id) || '');

    try {
      if (this.data.activeTab === 'friends') {
        const res = await http.request({ path: '/friends?page=1&pageSize=50', method: 'GET' });
        this.setData({ friendsList: normalizeList(res).map(toUser) });
      } else if (this.data.activeTab === 'requests') {
        const res = await http.request({ path: '/friends/requests?direction=incoming&status=PENDING', method: 'GET' });
        const items = normalizeList(res);
        const requestsList = await Promise.all(items.map(async (item) => {
          const senderId = String(item.senderId || item.userId || '');
          let nickname = '';
          try {
            const profile = await http.request({ path: `/users/${senderId}/profile`, method: 'GET' });
            nickname = profile && profile.nickname ? String(profile.nickname) : '';
          } catch (_) {}
          return {
            id: String(item.id || ''),
            senderId,
            senderName: nickname || `用户 ${senderId}`,
            message: String(item.message || ''),
            createdAt: String(item.createdAt || '')
          };
        }));
        this.setData({ requestsList });
      } else if (this.data.activeTab === 'following') {
        const res = await http.request({ path: `/users/${myId}/following?page=1&pageSize=50`, method: 'GET' });
        this.setData({ followingList: normalizeList(res).map((u) => Object.assign(toUser(u), { followed: true })) });
      } else if (this.data.activeTab === 'followers') {
        const res = await http.request({ path: `/users/${myId}/followers?page=1&pageSize=50`, method: 'GET' });
        const followingIds = await loadFollowingIdSet(http, myId);
        this.setData({
          followersList: normalizeList(res).map((u) => Object.assign(toUser(u), {
            followed: followingIds.has(String(u.id || u.userId || ''))
          }))
        });
      }
    } catch (err) {
      this.setData({
        friendsList: [],
        requestsList: [],
        followingList: [],
        followersList: [],
        error: (err && err.message) || '加载失败'
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async handleRequest(e) {
    const { id, action } = e.currentTarget.dataset;
    const { http } = getServices();
    try {
      await http.request({ path: `/friends/requests/${id}`, method: 'PATCH', data: { action } });
      wx.showToast({ title: action === 'ACCEPT' ? '已通过' : '已拒绝', icon: 'success' });
      this.loadData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    }
  },

  async removeFriend(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    const { http } = getServices();
    const confirmed = await confirmModal('解除好友', '确定解除与 TA 的好友关系吗？');
    if (!confirmed) return;
    try {
      await http.request({ path: `/friends/${id}`, method: 'DELETE' });
      wx.showToast({ title: '已解除好友', icon: 'none' });
      this.loadData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '解除失败', icon: 'none' });
    }
  },

  async toggleFollow(e) {
    const { id, followed, source } = e.currentTarget.dataset;
    if (!id) return;
    const isFollowed = followed === true || followed === 'true';
    // 粉絲頁的「已关注」只是狀態標示；取關只允許在「关注」頁進行。
    if (source === 'followers' && isFollowed) return;
    const { http } = getServices();
    try {
      await http.request({ path: `/users/${id}/follow`, method: isFollowed ? 'DELETE' : 'POST' });
      wx.showToast({ title: isFollowed ? '已取消关注' : '已关注', icon: 'none' });
      this.loadData();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
    }
  },

  async startChat(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    const { http, router } = getServices();
    wx.showLoading({ title: '创建会话...' });
    try {
      const res = await http.request({
        path: '/chats/conversations',
        method: 'POST',
        data: { type: 'DIRECT', userId: String(id) }
      });
      const conversationId = String((res && (res.id || res.conversationId)) || '');
      if (!conversationId) throw new Error('无法打开会话');
      wx.hideLoading();
      router.openChatRoom(conversationId, { type: 'DIRECT', peerName: (e.currentTarget.dataset.nickname || '') });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '无法发起聊天，必须是好友', icon: 'none' });
    }
  },

  goUserProfile(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    wx.navigateTo({ url: `/pages/user-profile/index?id=${id}` });
  },

  goNotifications() {
    wx.navigateTo({ url: '/pages/notifications/index' });
  }
});

function toUser(item) {
  return {
    id: String(item.id || item.userId || ''),
    nickname: String(item.nickname || '校园同学'),
    avatarUrl: String(item.avatarUrl || '')
  };
}

function confirmModal(title, content) {
  if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return Promise.resolve(false);
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      success: (res) => resolve(Boolean(res.confirm)),
      fail: () => resolve(false)
    });
  });
}
