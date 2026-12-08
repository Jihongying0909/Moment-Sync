const social = require('../../services/client');

function safeDecode(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value).trim();
  } catch (err) {
    return value.trim();
  }
}

Page({
  data: { title: '', description: '', category: '', campusLocation: '', date: '', time: '', capacity: '', saving: false },

  onLoad(options) {
    if (!options) return;
    const spotName = safeDecode(options.spotName || '');
    const campusLocation = safeDecode(options.campusLocation || '');
    const targetMonth = safeDecode(options.targetMonth || '');
    const patch = {};
    if (spotName) {
      patch.title = `约拍：${spotName}${targetMonth ? `（${targetMonth}月）` : ''}`;
      patch.category = '摄影约拍';
      patch.description = `想去「${spotName}」打卡拍实拍明信片，求同频搭子一起互拍～`;
    }
    if (campusLocation) {
      patch.campusLocation = campusLocation;
    } else if (spotName) {
      patch.campusLocation = spotName;
    }
    if (Object.keys(patch).length > 0) {
      this.setData(patch);
    }
  },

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
