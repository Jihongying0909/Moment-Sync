const memoryApi = require('../../services/client');

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    stories: [],
    loading: false,
    error: ''
  },

  onShow() {
    this.loadStories();
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadStories()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  loadStories() {
    this.setData({ loading: true, error: '' });
    return memoryApi.listStories()
      .then((stories) => {
        this.setData({ stories });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载记忆故事集失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onCreateStory() {
    return memoryApi.openStoryEditor();
  },

  onOpenStory(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(memoryApi.openStoryDetail(id)).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开故事集', icon: 'none' });
      }
    });
  }
});
