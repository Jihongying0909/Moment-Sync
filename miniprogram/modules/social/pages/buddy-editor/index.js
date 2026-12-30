const social = require('../../services/client');

const SCENE_OPTIONS = [
  { key: 'READING', label: '📖 阅读摘录', cover: '/uploads/scenery/buddy-photo-01.webp' },
  { key: 'STUDY', label: '📚 自习备考', cover: '/uploads/scenery/buddy-photo-05.webp' },
  { key: 'SPORTS', label: '🏃 运动活力', cover: '/uploads/scenery/buddy-photo-09.webp' },
  { key: 'PHOTO', label: '📷 寻景手账', cover: '/uploads/scenery/buddy-photo-11.webp' },
  { key: 'SKILL', label: '💡 竞赛技能', cover: '/uploads/scenery/buddy-photo-13.webp' },
  { key: 'LIFE', label: '🍵 生活习惯', cover: '/uploads/scenery/buddy-photo-15.webp' }
];

const QUICK_TEMPLATES = [
  {
    badge: '📖 共读摘录',
    category: 'READING',
    title: '《乡土中国》& 人文好书 7 天共读摘录局',
    campusLocation: '粤海汇典楼三楼阅读区',
    targetDays: '7',
    dailyMinutes: '45',
    capacity: '6',
    coverUrl: '/uploads/scenery/buddy-photo-01.webp',
    description: '每天抽出 45 分钟安静读完一章好书，拍下书页与手写书摘便签互相分享启发！'
  },
  {
    badge: '📚 早八自习',
    category: 'STUDY',
    title: '期末早八图书馆沉浸自习 & 番茄打卡小队',
    campusLocation: '汇智楼 / 启明楼靠窗自习区',
    targetDays: '14',
    dailyMinutes: '90',
    capacity: '6',
    coverUrl: '/uploads/scenery/buddy-photo-05.webp',
    description: '告别拖延！早上 8:30 前入座拍书桌打卡，每天至少完成 2 个番茄钟复习。'
  },
  {
    badge: '🏃 田径夜跑',
    category: 'SPORTS',
    title: '元平田径场晚风夜跑 3km 连续打卡局',
    campusLocation: '粤海元平田径运动场',
    targetDays: '7',
    dailyMinutes: '30',
    capacity: '6',
    coverUrl: '/uploads/scenery/buddy-photo-09.webp',
    description: '晚自习后 20:30 田径场四号道集合慢跑三公里，吹晚风看晚霞！'
  },
  {
    badge: '📷 花期手账',
    category: 'PHOTO',
    title: '深大冬日花信 & 校园速写手账每日一拍',
    campusLocation: '杜鹃山落羽杉 / 守忠楼紫荆道',
    targetDays: '7',
    dailyMinutes: '35',
    capacity: '5',
    coverUrl: '/uploads/scenery/buddy-photo-11.webp',
    description: '用镜头或速写本记录十二月深大的落羽杉、三角梅和紫荆花！'
  },
  {
    badge: '💡 算法共创',
    category: 'SKILL',
    title: '算法每日两题 & 大创项目共创冲刺室',
    campusLocation: '致信楼研讨间 / 线上同步',
    targetDays: '10',
    dailyMinutes: '60',
    capacity: '5',
    coverUrl: '/uploads/scenery/buddy-photo-13.webp',
    description: '每天打卡两道算法题或推进一个项目模块，周末线下咖啡馆复盘。'
  },
  {
    badge: '🍵 元气早餐',
    category: 'LIFE',
    title: '早八元气早餐 & 戒熬夜健康作息 7 日契约',
    campusLocation: '听山餐厅 / 伐木餐厅',
    targetDays: '7',
    dailyMinutes: '20',
    capacity: '6',
    coverUrl: '/uploads/scenery/buddy-photo-15.webp',
    description: '早上 8:30 前晒出热腾腾的食堂早餐，晚上 23:30 前放下手机互道晚安！'
  }
];

function safeDecode(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value).trim();
  } catch (err) {
    return value.trim();
  }
}

Page({
  data: {
    scenes: SCENE_OPTIONS,
    templates: QUICK_TEMPLATES,
    title: '',
    description: '',
    category: '',
    coverUrl: '',
    campusLocation: '',
    date: '',
    time: '',
    capacity: '6',
    targetDays: '7',
    dailyMinutes: '45',
    createGroupChat: true,
    groupChatName: '',
    saving: false
  },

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

  onSelectScene(event) {
    const key = event.currentTarget.dataset.key;
    const cover = event.currentTarget.dataset.cover;
    this.setData({ category: key, coverUrl: cover || this.data.coverUrl });
  },

  onApplyTemplate(event) {
    const idx = Number(event.currentTarget.dataset.idx);
    const tpl = QUICK_TEMPLATES[idx];
    if (!tpl) return;
    this.setData({
      category: tpl.category,
      title: tpl.title,
      campusLocation: tpl.campusLocation,
      targetDays: tpl.targetDays,
      dailyMinutes: tpl.dailyMinutes,
      capacity: tpl.capacity,
      coverUrl: tpl.coverUrl,
      description: tpl.description
    });
  },

  clearTime() {
    this.setData({ date: '', time: '' });
  },

  toggleGroupChat() {
    this.setData({ createGroupChat: !this.data.createGroupChat });
  },

  async submit() {
    const { title, description, category, coverUrl, campusLocation, date, time, capacity, targetDays, dailyMinutes, createGroupChat, groupChatName, saving } = this.data;
    if (saving) return;
    if (!title.trim()) return wx.showToast({ title: '请填写结伴打卡标题', icon: 'none' });
    if (Boolean(date) !== Boolean(time)) {
      return wx.showToast({ title: '请同时选择日期和时间', icon: 'none' });
    }
    this.setData({ saving: true });
    try {
      const buddy = await social.createBuddy({
        title: title.trim(),
        description: description.trim(),
        category: (category || 'STUDY').trim(),
        coverUrl: coverUrl || null,
        campusLocation: campusLocation.trim(),
        activityTime: date ? date + ' ' + time : null,
        capacity: capacity ? Number(capacity) : 4,
        targetDays: targetDays ? Number(targetDays) : 7,
        dailyMinutes: dailyMinutes ? Number(dailyMinutes) : 45,
        createGroupChat: Boolean(createGroupChat),
        groupChatName: createGroupChat && groupChatName && groupChatName.trim() ? groupChatName.trim() : undefined
      });
      wx.redirectTo({ url: '/modules/social/pages/buddy-detail/index?id=' + buddy.id });
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ saving: false });
    }
  }
});
