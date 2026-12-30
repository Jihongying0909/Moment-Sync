const social = require('../../services/client');
const { getServices } = require('../../../../app');

const SCENE_CONFIG = {
  READING: {
    badge: '📖 阅读摘录',
    hint: '摘录今天读到最触动的一句话，或记录读完的章节与页码…',
    photos: [
      '/uploads/scenery/buddy-photo-01.webp',
      '/uploads/scenery/buddy-photo-02.webp',
      '/uploads/scenery/buddy-photo-03.webp',
      '/uploads/scenery/buddy-photo-04.webp'
    ]
  },
  STUDY: {
    badge: '📚 自习备考',
    hint: '记录今天在图书馆刷完的章节、背完的单词或复习心得…',
    photos: [
      '/uploads/scenery/buddy-photo-05.webp',
      '/uploads/scenery/buddy-photo-06.webp',
      '/uploads/scenery/buddy-photo-07.webp',
      '/uploads/scenery/buddy-photo-08.webp'
    ]
  },
  SPORTS: {
    badge: '🏃 运动活力',
    hint: '晒出今晚的跑道晚霞、配速里程或球场运动瞬间…',
    photos: [
      '/uploads/scenery/buddy-photo-09.webp',
      '/uploads/scenery/buddy-photo-10.webp'
    ]
  },
  PHOTO: {
    badge: '📷 寻景手账',
    hint: '分享今天在校园捕捉到的花期机位、速写涂鸦或手账拼贴…',
    photos: [
      '/uploads/scenery/buddy-photo-11.webp',
      '/uploads/scenery/buddy-photo-12.webp'
    ]
  },
  SKILL: {
    badge: '💡 竞赛技能',
    hint: '记录今日刷题进度、大创原型推进或英语口语对练收获…',
    photos: [
      '/uploads/scenery/buddy-photo-13.webp',
      '/uploads/scenery/buddy-photo-14.webp'
    ]
  },
  LIFE: {
    badge: '🍵 生活习惯',
    hint: '记录早睡早起早餐打卡、每日八杯水或食堂暖心美食…',
    photos: [
      '/uploads/scenery/buddy-photo-15.webp',
      '/uploads/scenery/buddy-photo-16.webp'
    ]
  }
};

function detectSceneKey(raw) {
  const s = String(raw || '').trim();
  const u = s.toUpperCase();
  if (u.includes('READ') || s.includes('阅读') || s.includes('读书') || s.includes('书摘')) return 'READING';
  if (u.includes('STUDY') || s.includes('自习') || s.includes('学习') || s.includes('考研') || s.includes('背词') || s.includes('期末')) return 'STUDY';
  if (u.includes('SPORT') || u.includes('RUN') || s.includes('运动') || s.includes('夜跑') || s.includes('跑步') || s.includes('球')) return 'SPORTS';
  if (u.includes('PHOTO') || s.includes('约拍') || s.includes('摄影') || s.includes('寻景') || s.includes('手账') || s.includes('速写')) return 'PHOTO';
  if (u.includes('SKILL') || u.includes('CODE') || s.includes('竞赛') || s.includes('算法') || s.includes('口语') || s.includes('大创') || s.includes('比赛')) return 'SKILL';
  if (u.includes('LIFE') || u.includes('FOOD') || u.includes('EVENT') || s.includes('生活') || s.includes('早起') || s.includes('探店') || s.includes('习惯') || s.includes('弹唱')) return 'LIFE';
  return 'STUDY';
}

function resolveImg(url, env) {
  if (!url || typeof url !== 'string') return '';
  if (env && env.mode === 'cloud') {
    const cover = /\/uploads\/scenery\/(szu-(?:yh-(?:0[1-9]|1[0-8])|lh-(?:0[1-9]|1[0-4])))\.(?:webp|jpg)/i.exec(url);
    if (cover) return '/assets/scenery/' + cover[1].toLowerCase() + '.jpg';
    const buddy = /^\/uploads\/scenery\/(buddy-photo-[\w-]+)\.webp$/.exec(url);
    if (buddy) return '/modules/social/demo/' + buddy[1] + '.jpg';
    const real = /^\/uploads\/scenery\/(szu-real-[\w-]+)\.webp$/.exec(url);
    if (real) return '/modules/post/demo/' + real[1] + '.jpg';
    const demo = /^\/uploads\/scenery\/((?:avatar|demo-photo|user-photo|spot-inner|postcard-art)-[\w-]+)\.webp$/.exec(url);
    if (demo) return '/modules/agent/demo/' + demo[1] + '.jpg';
  }
  if (env && /^\/(?:uploads\/|api\/files\/)/.test(url) && /^https?:\/\//.test(env.apiBaseUrl || '')) {
    return env.apiBaseUrl.replace(/\/api\/?$/, '').replace(/\/$/, '') + url;
  }
  return url;
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

Page({
  data: {
    id: '',
    detail: null,
    owner: false,
    loading: true,
    error: '',
    note: '',
    joining: false,
    leaving: false,
    draft: '',
    posting: false,
    opening: false,
    messages: [],
    messagePage: 0,
    moreMessages: false,
    loadingMessages: false,
    messageError: '',

    sceneBadge: '📚 自习备考',
    sceneHint: SCENE_CONFIG.STUDY.hint,
    presetPhotos: [],
    pomoPresets: [15, 25, 45, 60],
    pomoPreset: 25,
    pomoLeft: 1500,
    pomoClock: '25:00',
    pomoProgress: 0,
    pomoRunning: false,
    pomoDone: false,

    checkinContent: '',
    checkinMinutes: 45,
    checkinRawUrl: '',
    checkinDisplayUrl: '',
    localTempImage: '',
    syncToPost: true,
    checkingIn: false
  },

  onLoad(options) {
    this.setData({ id: String((options && options.id) || '') });
    return Promise.all([this.load(), this.loadMessages(1)]);
  },

  onUnload() {
    this.stopPomoTimer();
  },

  stopPomoTimer() {
    if (this._pomoTimer) {
      clearInterval(this._pomoTimer);
      this._pomoTimer = null;
    }
    if (this.data.pomoRunning) {
      this.setData({ pomoRunning: false });
    }
  },

  async load() {
    const services = getServices() || {};
    const env = services.env;
    try {
      const detail = await social.getBuddy(this.data.id);
      const sceneKey = detectSceneKey(detail.category);
      const cfg = SCENE_CONFIG[sceneKey] || SCENE_CONFIG.STUDY;
      const presets = cfg.photos.map((raw) => ({ raw, display: resolveImg(raw, env) }));

      detail.displayCover = resolveImg(detail.coverUrl, env);
      detail.displayOwnerAvatar = resolveImg(detail.ownerAvatar, env);
      detail.ownerInitial = String(detail.ownerNickname || '同').slice(0, 1);
      detail.leaderboard = Array.isArray(detail.leaderboard)
        ? detail.leaderboard.map((p, idx) => Object.assign({}, p, {
            rank: idx + 1,
            initial: String(p.nickname || '同').slice(0, 1),
            displayAvatar: resolveImg(p.avatarUrl, env)
          }))
        : [];
      detail.checkins = Array.isArray(detail.checkins)
        ? detail.checkins.map((c) => Object.assign({}, c, {
            initial: String(c.nickname || '同').slice(0, 1),
            displayAvatar: resolveImg(c.avatarUrl, env),
            displayImage: resolveImg(c.imageUrl, env),
            dayText: String(c.checkinDate || c.createdAt || '').slice(0, 10)
          }))
        : [];

      const dailyMins = Number(detail.dailyMinutes) || 45;
      const initPreset = [15, 25, 45, 60].includes(dailyMins) ? dailyMins : 25;
      const patch = {
        detail,
        // 报名名单仅向发起者返回，空名单也表示当前用户是发起者。
        owner: Array.isArray(detail.signups),
        sceneBadge: cfg.badge,
        sceneHint: cfg.hint,
        presetPhotos: presets,
        error: ''
      };
      if (!this.data.checkinRawUrl && !this.data.localTempImage && presets.length) {
        patch.checkinRawUrl = presets[0].raw;
        patch.checkinDisplayUrl = presets[0].display;
      }
      if (!this.data.pomoRunning && !this.data.pomoDone) {
        patch.pomoPreset = initPreset;
        patch.pomoLeft = initPreset * 60;
        patch.pomoClock = formatClock(initPreset * 60);
        patch.checkinMinutes = dailyMins;
      }
      this.setData(patch);
    } catch (err) {
      this.setData({ error: err.message });
    } finally {
      this.setData({ loading: false });
    }
  },

  setField(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({ [key]: event.detail.value });
  },

  toggleSyncPost() {
    this.setData({ syncToPost: !this.data.syncToPost });
  },

  onPickPomoPreset(event) {
    const mins = Number(event.currentTarget.dataset.mins) || 25;
    this.stopPomoTimer();
    this.setData({
      pomoPreset: mins,
      pomoLeft: mins * 60,
      pomoClock: formatClock(mins * 60),
      pomoProgress: 0,
      pomoDone: false,
      checkinMinutes: mins
    });
  },

  onTogglePomo() {
    if (this.data.pomoRunning) {
      this.stopPomoTimer();
      return;
    }
    let left = this.data.pomoLeft > 0 ? this.data.pomoLeft : this.data.pomoPreset * 60;
    const total = Math.max(1, this.data.pomoPreset * 60);
    this.setData({ pomoRunning: true, pomoDone: false, pomoLeft: left, pomoClock: formatClock(left) });
    this._pomoTimer = setInterval(() => {
      if (this.data.pomoLeft > 1) {
        const next = this.data.pomoLeft - 1;
        this.setData({
          pomoLeft: next,
          pomoClock: formatClock(next),
          pomoProgress: Math.min(100, Math.round(((total - next) / total) * 100))
        });
      } else {
        this.onCompletePomo();
      }
    }, 1000);
  },

  onResetPomo() {
    this.stopPomoTimer();
    const sec = this.data.pomoPreset * 60;
    this.setData({ pomoLeft: sec, pomoClock: formatClock(sec), pomoProgress: 0, pomoDone: false });
  },

  onCompletePomo() {
    this.stopPomoTimer();
    const mins = this.data.pomoPreset;
    const content = this.data.checkinContent || `完成 ${mins} 分钟同频番茄专注打卡！${this.data.sceneBadge}继续加油～`;
    this.setData({
      pomoLeft: 0,
      pomoClock: '00:00',
      pomoProgress: 100,
      pomoDone: true,
      checkinMinutes: mins,
      checkinContent: content
    });
    if (typeof wx !== 'undefined' && wx.showToast) {
      wx.showToast({ title: '专注完成，已填入打卡', icon: 'success' });
    }
  },

  onPickPresetPhoto(event) {
    const raw = event.currentTarget.dataset.raw;
    const display = event.currentTarget.dataset.display;
    this.setData({ localTempImage: '', checkinRawUrl: raw, checkinDisplayUrl: display });
  },

  onChooseAlbumPhoto() {
    const choose = (typeof wx !== 'undefined' && wx.chooseMedia)
      ? () => new Promise((resolve, reject) => wx.chooseMedia({ count: 1, mediaType: ['image'], success: resolve, fail: reject }))
      : () => new Promise((resolve, reject) => wx.chooseImage({ count: 1, success: resolve, fail: reject }));
    choose()
      .then((res) => {
        const file = (res.tempFiles && res.tempFiles[0] && (res.tempFiles[0].tempFilePath || res.tempFiles[0].path))
          || (res.tempFilePaths && res.tempFilePaths[0]);
        if (file) {
          this.setData({ localTempImage: file, checkinDisplayUrl: file });
        }
      })
      .catch(() => {});
  },

  async submitCheckin() {
    if (this.data.checkingIn) return;
    const content = String(this.data.checkinContent || '').trim();
    if (!content) {
      return wx.showToast({ title: '请写下今日打卡心得或书摘', icon: 'none' });
    }
    this.setData({ checkingIn: true });
    try {
      let imageUrl = this.data.checkinRawUrl || '';
      if (this.data.localTempImage) {
        const { http } = getServices();
        imageUrl = await http.uploadImage(this.data.localTempImage, 'file', 'POST');
      }
      const res = await social.checkinBuddy(this.data.id, {
        content,
        focusMinutes: Math.max(1, Number(this.data.checkinMinutes) || 25),
        imageUrl: imageUrl || null,
        syncToPost: Boolean(this.data.syncToPost)
      });
      wx.showToast({ title: `打卡成功！连续 ${res && res.streakDays ? res.streakDays : 1} 天`, icon: 'success' });
      this.setData({ checkinContent: '', localTempImage: '' });
      await this.load();
    } catch (err) {
      wx.showToast({ title: err.message || '打卡失败', icon: 'none' });
    } finally {
      this.setData({ checkingIn: false });
    }
  },

  async signup() {
    if (this.data.joining || this.data.detail.joined) return;
    this.setData({ joining: true });
    try {
      await social.signupBuddy(this.data.id, this.data.note.trim() || '一起坚持打卡！');
      wx.showToast({ title: '已加入结伴小队', icon: 'success' });
      await this.load();
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ joining: false });
    }
  },

  async leaveBuddyPact() {
    if (this.data.leaving || !this.data.detail || !this.data.detail.joined) return;
    if (typeof wx !== 'undefined' && wx.showModal) {
      const res = await new Promise((resolve) => wx.showModal({
        title: '退出结伴打卡',
        content: '确定退出该结伴打卡项目吗？退出后将不再收到今日待办提醒。',
        success: resolve,
        fail: () => resolve({ confirm: false })
      }));
      if (!res.confirm) return;
    }
    this.setData({ leaving: true });
    try {
      await social.leaveBuddy(this.data.id);
      if (typeof wx !== 'undefined' && wx.showToast) wx.showToast({ title: '已退出打卡', icon: 'success' });
      await this.load();
    } catch (err) {
      if (typeof wx !== 'undefined' && wx.showToast) wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    } finally {
      this.setData({ leaving: false });
    }
  },

  async closeBuddyPact() {
    if (this.data.leaving || !this.data.owner) return;
    if (typeof wx !== 'undefined' && wx.showModal) {
      const res = await new Promise((resolve) => wx.showModal({
        title: '结束打卡项目',
        content: '你是发起人，确定结束并关闭该结伴打卡项目吗？',
        success: resolve,
        fail: () => resolve({ confirm: false })
      }));
      if (!res.confirm) return;
    }
    this.setData({ leaving: true });
    try {
      await social.closeBuddy(this.data.id);
      if (typeof wx !== 'undefined' && wx.showToast) wx.showToast({ title: '项目已结束', icon: 'success' });
      if (typeof wx !== 'undefined' && wx.navigateBack) wx.navigateBack();
    } catch (err) {
      if (typeof wx !== 'undefined' && wx.showToast) wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    } finally {
      this.setData({ leaving: false });
    }
  },

  async loadMessages(page) {
    const services = getServices() || {};
    const env = services.env;
    this.setData({ loadingMessages: true, messageError: '' });
    try {
      const rows = (await social.listBuddyMessages(this.data.id, page)).map((r) => Object.assign({}, r, {
        displayAvatar: resolveImg(r.avatarUrl, env),
        initial: String(r.nickname || '同').slice(0, 1),
        timeText: String(r.createdAt || '').replace('T', ' ').slice(0, 16)
      }));
      const previous = page === 1 ? [] : this.data.messages;
      const seen = new Set(previous.map((row) => row.id));
      this.setData({
        messages: previous.concat(rows.filter((row) => !seen.has(row.id))),
        messagePage: page,
        moreMessages: rows.length === 20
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

  onOpenUser(event) {
    const uid = event.currentTarget.dataset.uid;
    const { router } = getServices();
    if (uid && router && router.openUserProfile) return router.openUserProfile(String(uid));
  },

  onOpenSyncedPost(event) {
    const pid = event.currentTarget.dataset.pid;
    const { router } = getServices();
    const openFn = router && (router.openDetail || router.openPostDetail);
    if (pid && openFn) return openFn.call(router, String(pid));
  },

  onPreviewPhoto(event) {
    const src = event.currentTarget.dataset.src;
    if (src && typeof wx !== 'undefined' && wx.previewImage) {
      wx.previewImage({ current: src, urls: [src] });
    }
  },

  async openChat(event) {
    if (this.data.opening) return;
    const preferGroup = this.data.owner || Boolean(event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.group === 'true');
    this.setData({ opening: true });
    try {
      const chat = preferGroup ? await social.openBuddyGroup(this.data.id) : await social.openBuddyDirect(this.data.id);
      const opened = await getServices().router.openChatRoom(chat.conversationId || chat.id);
      if (!opened) throw new Error('无法打开会话');
    } catch (err) {
      wx.showToast({ title: err.message, icon: 'none' });
    } finally {
      this.setData({ opening: false });
    }
  }
});
