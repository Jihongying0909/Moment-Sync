const { getServices } = require('../../app');

Page({
  data: {
    activeTab: '', 
    notifications: [],
    tabs: [
      { label: '全部', value: '' },
      { label: '互动', value: 'INTERACTION' },
      { label: '社交', value: 'RELATION' },
      { label: '系统', value: 'SYSTEM' },
      { label: '胶囊', value: 'CAPSULE' } // 修改了这里
    ]
  },

  notificationRequestId: 0,

  onShow() { this.loadNotifications(); },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.val });
    return this.loadNotifications();
  },

  async loadNotifications() {
    const { http } = getServices();
    const currentTab = this.data.activeTab;
    const requestId = ++this.notificationRequestId;
    try {
      let path = '/notifications?page=1&pageSize=20';
      if (currentTab) path += `&category=${currentTab}`;
      const res = await http.request({ path, method: 'GET' });

      if (requestId !== this.notificationRequestId) return;

      this.setData({ notifications: res.items || [] });
    } catch (err) {
      if (requestId !== this.notificationRequestId) return;
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  async markAllRead() {
    const { http } = getServices();
    try {
      await http.request({ path: '/notifications/read-all', method: 'PUT' });
      wx.showToast({ title: '已全部已读', icon: 'success' });
      this.loadNotifications();
    } catch (err) {}
  },

  // 新增：点击通知跳转
  onTapNotification(e) {
    const item = e.currentTarget.dataset.item;
    // 如果后端返回了 targetType 和 targetId，就可以跳转
    if (!item || !item.targetType || !item.targetId) return;

    const { router } = getServices();
    
    if (item.targetType === 'POST') {
      router.openDetail(item.targetId);
    } else if (item.targetType === 'USER') {
      router.openUserProfile(item.targetId);
    } else if (item.targetType === 'CAPSULE') {
      // 如果有胶囊详情页，可以在这里跳转，目前先跳到胶囊列表
      router.openCapsules(); 
    } else if (item.targetType === 'FRIEND_REQUEST') {
      // 后端对 FRIEND_ACCEPTED 也沿用 FRIEND_REQUEST 作为 targetType，按 type 区分入口。
      const tab = item.type === 'FRIEND_ACCEPTED' ? 'friends' : 'requests';
      wx.navigateTo({ url: `/pages/friends/index?tab=${tab}` });
    }
  }
});
