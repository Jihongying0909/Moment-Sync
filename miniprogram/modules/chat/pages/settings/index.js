// 群设置（郑凯柔 · 第二周「消息」模块）：查看名册、改名、邀请好友、移出成员、退群。
// 对接 /api/chats/conversations/{id}/members 的 GET / PATCH / POST / DELETE 与 DELETE /{userId}。

const { getServices } = require('../../../../app');

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

function memberUserId(member) {
  if (!member || typeof member !== 'object') return '';
  if (member.user && member.user.id !== undefined) return String(member.user.id);
  if (member.userId !== undefined) return String(member.userId);
  if (member.id !== undefined) return String(member.id);
  return '';
}

function memberNickname(member) {
  if (!member || typeof member !== 'object') return '校园同学';
  if (member.user && member.user.nickname) return String(member.user.nickname);
  if (member.nickname) return String(member.nickname);
  return `用户 ${memberUserId(member)}`;
}

function memberAvatar(member) {
  if (!member || typeof member !== 'object') return '';
  if (member.user && member.user.avatarUrl) return String(member.user.avatarUrl);
  return String(member.avatarUrl || '');
}

Page({
    openPerson: require('../../../../services/open-person'),

  data: {
    conversationId: '',
    groupName: '',
    ownerId: '',
    myId: '',
    isOwner: false,
    members: [],
    candidates: [], filterText:'',
    selectedIds: [],
    loading: false,
    submitting: false,
    error: ''
  },

  onLoad(options) {
    const { auth } = getServices();
    const user = auth.getUser() || {};
    const opts = options || {};
    if (!opts.id) {
      wx.showToast({ title: '缺少会话ID', icon: 'none' });
      return wx.navigateBack();
    }
    const myId = String(user.id === undefined || user.id === null ? '' : user.id);
    const ownerId = String(opts.ownerId || '');
    this.setData({
      conversationId: String(opts.id),
      groupName: decodeName(opts.name),
      ownerId,
      myId,
      isOwner: ownerId !== '' && ownerId === myId
    });
    return this.loadMembers();
  },

  loadMembers() {
    const { http } = getServices();
    this.setData({ loading: true, error: '' });
    return http.request({ path: `/chats/conversations/${this.data.conversationId}/members`, method: 'GET' })
      .then((res) => {
        const members = normalizeList(res).map((member) => {
          const userId = memberUserId(member);
          return {
            userId,
            nickname: memberNickname(member),
            avatarUrl: memberAvatar(member),
            role: String((member && member.role) || 'MEMBER'),
            active: member && member.active === false ? false : true,
            isSelf: userId !== '' && userId === this.data.myId,
            canKick: this.data.isOwner && userId !== '' && userId !== this.data.myId
          };
        });
        this.setData({ members });
        return this.loadCandidates();
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '名册加载失败' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  loadCandidates() {
    const { auth, http } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();
    const memberIds = new Set(this.data.members.map((m) => m.userId));
    return http.request({ path: '/friends?page=1&pageSize=50', method: 'GET' })
      .then(async (res) => {
        const candidates = (res && (res.hasMore || res.total>50) ? await require('../../more-friends')(http,res) : normalizeList(res)).map((item) => ({
          id: String(item.id || item.userId || ''),
          nickname: String(item.nickname || '校园同学'),
          avatarUrl: String(item.avatarUrl || ''),
          selected: this.data.selectedIds.includes(String(item.id || item.userId || ''))
        })).filter((item) => item.id && !memberIds.has(item.id));
        this.setData({candidates,filterText:'',selectedIds:candidates.filter(f=>f.selected).map(f=>f.id)});
      })
      .catch(() => {
        this.setData({ candidates: [] });
      });
  },

  onRename() {
    if (!this.data.isOwner) {
      wx.showToast({ title: '只有群主可以改名', icon: 'none' });
      return;
    }
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '修改群名称',
      editable: true,
      placeholderText: this.data.groupName || '输入新的群名称',
      success: (res) => {
        if (res.confirm && res.content) this.renameGroup(res.content);
      }
    });
  },

  async renameGroup(name) {
    const nextName = String(name || '').trim();
    if (!nextName) {
      wx.showToast({ title: '群名称不能为空', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    const { http } = getServices();
    try {
      await http.request({
        path: `/chats/conversations/${this.data.conversationId}/members`,
        method: 'PATCH',
        data: { name: nextName }
      });
      this.setData({ groupName: nextName });
      wx.showToast({ title: '已更新群名', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '改名失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  filterFriends(event){
    const filterText=event.detail.value;
    const key=filterText.trim().toLowerCase();
    this.setData({filterText,candidates:this.data.candidates.map(f=>({...f,hidden:!(f.nickname.toLowerCase().includes(key)||f.id.includes(key))}))});
  },
  toggleCandidate(event) {
    const id = String((event.currentTarget.dataset || {}).id || '');
    if (!id) return;
    if(!this.data.selectedIds.includes(id) && this.data.selectedIds.length>=50-this.data.members.length){
      return wx.showToast({title:'群聊最多 50 人',icon:'none'});
    }
    const candidates = this.data.candidates.map((c) => (
      c.id === id ? Object.assign({}, c, { selected: !c.selected }) : c
    ));
    this.setData({
      candidates,
      selectedIds: candidates.filter((c) => c.selected).map((c) => c.id)
    });
  },

  async onInvite() {
    const memberIds = this.data.selectedIds.slice();
    if (memberIds.length === 0) {
      wx.showToast({ title: '请先勾选要邀请的好友', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    const { http } = getServices();
    try {
      await http.request({
        path: `/chats/conversations/${this.data.conversationId}/members`,
        method: 'POST',
        data: { userIds: memberIds }
      });
      wx.showToast({ title: '已邀请加入群聊', icon: 'success' });
      this.setData({ selectedIds: [] });
      await this.loadMembers();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '邀请失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  onKick(event) {
    const userId = String((event.currentTarget.dataset || {}).userId || '');
    if (!userId) return;
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '移出成员',
      content: '确定将该成员移出群聊吗？',
      success: (res) => {
        if (res.confirm) this.kickMember(userId);
      }
    });
  },

  async kickMember(userId) {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    const { http } = getServices();
    try {
      await http.request({
        path: `/chats/conversations/${this.data.conversationId}/members/${userId}`,
        method: 'DELETE'
      });
      wx.showToast({ title: '已移出成员', icon: 'success' });
      await this.loadMembers();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '移出失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },

  onLeave() {
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '退出群聊',
      content: this.data.isOwner ? '退出后群主将自动移交给剩余成员，确定退出吗？' : '确定退出该群聊吗？',
      success: (res) => {
        if (res.confirm) this.leaveGroup();
      }
    });
  },

  async leaveGroup() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    const { http, router } = getServices();
    try {
      await http.request({
        path: `/chats/conversations/${this.data.conversationId}/members`,
        method: 'DELETE'
      });
      wx.showToast({ title: '已退出群聊', icon: 'none' });
      wx.navigateBack({
        delta: 2,
        fail: () => (router && router.openChat ? router.openChat() : undefined)
      });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '退群失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});

function decodeName(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (!text.includes('%')) return text;
  try {
    return decodeURIComponent(text);
  } catch (_) {
    return text;
  }
}
