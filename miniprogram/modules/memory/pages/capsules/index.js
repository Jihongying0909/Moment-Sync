const memoryApi = require('../../services/client');

Page({
  data: {
    lockedList: [],
    unlockedList: [],
    lockedCount: 0,
    unlockedCount: 0,
    loading: false,
    error: ''
  },

  onLoad() {
    this.loadCapsules();
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadCapsules()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  loadCapsules() {
    this.setData({ loading: true, error: '' });
    return memoryApi.listCapsules()
      .then((res) => {
        if(res.unlockedCount&&this.selectComponent){
          const pal=this.selectComponent('#xiaoshi')
          if(pal&&pal.remind)pal.remind('有已开启的时光胶囊，可以拆信啦。')
        }
        this.setData({
          lockedList: res.lockedList,
          unlockedList: res.unlockedList,
          lockedCount: res.lockedCount,
          unlockedCount: res.unlockedCount
        });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载时光胶囊失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onTapLocked(event) {
    const label = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.countdown) || '尚未到开启时间';
    if (typeof wx !== 'undefined' && wx.showToast) {
      wx.showToast({ title: `胶囊封存中：${label}`, icon: 'none' });
    }
  },

  onOpenUnlocked(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(memoryApi.openPost(id)).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开胶囊内容', icon: 'none' });
      }
    });
  }
});
