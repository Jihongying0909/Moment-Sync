const social = require('../../services/client');

Page({
  data: { title: '', description: '', category: '', campusLocation: '', date: '', time: '', capacity: '', saving: false },

  setField(event) {
    this.setData({ [event.currentTarget.dataset.key]: event.detail.value });
  },

  clearTime() {
    this.setData({ date: '', time: '' });
  },

  async submit() {
    const { title, description, category, campusLocation, date, time, capacity, saving } = this.data;
    if (saving) return;
    if (!title.trim()) return wx.showToast({ title: '请填写招募标题', icon: 'none' });
    if (Boolean(date) !== Boolean(time)) {
      return wx.showToast({ title: '请同时选择日期和时间', icon: 'none' });
    }
    this.setData({ saving: true });
    try {
      const buddy = await social.createBuddy({
        title: title.trim(), description: description.trim(), category: category.trim(),
        campusLocation: campusLocation.trim(), activityTime: date ? date + ' ' + time : null,
        capacity: capacity ? Number(capacity) : null
      });
      wx.redirectTo({ url: '/modules/social/pages/buddy-detail/index?id=' + buddy.id });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ saving: false });
    }
  }
});
