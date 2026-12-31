var api = require('../../services/client');
var model = require('../../services/post-model');
var week2 = require('../../services/week2-model');

var DRAFT_KEY = 'moment_sync_post_draft';
function remoteMedia(path) {
  return /^(https?:\/\/(?!(?:tmp|usr)\/)|cloud:\/\/|\/api\/|\/uploads\/)/i.test(path||'');
}
var SCENERY_CAMPUSES = [
  { value: 'YUEHAI', label: '粤海校区' },
  { value: 'LIHU', label: '丽湖校区' }
];

// 本地日期格式化为 YYYY-MM-DD（用本地时区，避免 toISOString 的 UTC 偏移）。
function formatLocalDate(date) {
  var d = date instanceof Date ? date : new Date();
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 事件发生日期最晚为今天；时光胶囊开启最早为明天（禁止今天及过去）。
function dateBounds(now) {
  var base = now instanceof Date ? now : new Date();
  var tomorrow = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
  return { maxEventDate: formatLocalDate(base), minUnlockDate: formatLocalDate(tomorrow) };
}

function pickerOption(options, event) {
  var index = event && event.detail && event.detail.value;
  if (typeof index === 'string' && /^(0|[1-9]\d*)$/.test(index)) index = Number(index);
  return Number.isInteger(index) && index >= 0 ? options[index] : undefined;
}

function circleOptions(circles, circleId) {
  var list = [{ value: '', label: '不加入圈子' }].concat(circles);
  var index = list.findIndex(function (item) { return item.value === circleId; });
  // 编辑或恢复草稿时，原圈子可能不在第一页中。
  if (index === -1) index = list.push({ value: circleId, label: '原圈子' }) - 1;
  return { circleId: circleId, circleOptions: list, circleIndex: index };
}

function locationPatch(locations, value) {
  return {
    campusLocation: value,
    locationOptions: locations.length ? model.decorateOptions(locations, value) : []
  };
}

function blankDraft() {
  return {
    title: '', content: '', media: [],
    eventDate: '', visibility: 'PUBLIC', circleId: '',
    unlockAt: '', tagIds: [], mood: '', campusLocation: '',
    scenerySpotId: '', scenerySpotName: ''
  };
}

// 把风物服务返回的归一化点位压成选择器可用的轻量选项，ID 一律字符串。
// scenery.listSpots() 归一化后是 {items, totalCount, ...} 对象，兼容旧数组入参。
// 路由跳转会 encodeURIComponent 中文参数；部分运行环境 onLoad 不会自动解码。
function decodeQueryValue(value) {
  var text = String(value || '');
  if (!text) return '';
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

function toSpotOptions(list) {
  var source = Array.isArray(list) ? list
    : (list && Array.isArray(list.items)) ? list.items
    : [];
  return source.map(function (item) {
    var id = String((item && (item.id || item.spotId)) || '');
    return {
      value: /^[1-9]\d*$/.test(id) ? id : '',
      label: String((item && item.name) || '深大风物'),
      campus: String((item && item.campus) || 'YUEHAI').toUpperCase() === 'LIHU' ? 'LIHU' : 'YUEHAI',
      stampLabel: String((item && item.stampLabel) || '荔园')
    };
  }).filter(function (item) { return item.value; });
}

Page({
  data: {
    mode: 'create',
    postId: '',
    title: '', content: '', titleLength: 0, contentLength: 0,
    media: [],
    imagePath: '', imageSize: 0,
    eventDate: '', maxEventDate: '', minUnlockDate: '',
    visibility: 'PUBLIC', visibilityOptions: [
      { value: 'PUBLIC', label: '所有人公开' },
      { value: 'CONNECTIONS', label: '关注者/好友可见' },
      { value: 'PRIVATE', label: '仅自己可见' }
    ],
    circleId: '', circleIndex: 0, circleLabel: '', circleOptions: [],
    unlockAt: '', isCapsule: false,
    tags: [], moods: [], locations: [],
    tagOptions: [], moodOptions: [], locationOptions: [],
    tagIds: [], mood: '', campusLocation: '',
    // 第三周：风物打卡联动
    sceneryCampuses: SCENERY_CAMPUSES,
    sceneryCampus: 'YUEHAI',
    scenerySpotId: '', scenerySpotName: '', spotIndex: 0,
    spotOptions: [], spotOptionsLoaded: false, spotError: '',
    stampVisible: false, unlockedStamp: null,
    successToastVisible: false,
    configError: '', error: '', status: 'idle',
    uploading: false, submitting: false,
    polishVisible: false
  },

  onLoad: function (options) {
    this._generation = 0;
    var host=this.getHostServices();
    var me=host && host.auth && host.auth.getUser();
    this._draftKey=me && me.id ? DRAFT_KEY+':'+String(me.id) : '';
    var canCloudVideo = typeof wx !== 'undefined' && wx && wx.cloud && typeof wx.cloud.uploadFile === 'function';
    this.setData({imageOnly:!!(host && host.env && host.env.mode==='cloud' && !canCloudVideo)});
    var bounds = dateBounds(new Date());
    this.setData({ maxEventDate: bounds.maxEventDate, minUnlockDate: bounds.minUnlockDate });
    var id = options && options.id;
    if (id && /^[1-9]\d*$/.test(String(id))) {
      this.setData({ mode: 'edit', postId: String(id) });
      wx.setNavigationBarTitle && wx.setNavigationBarTitle({ title: '编辑印记' });
      this.loadPost(String(id));
    } else {
      this.restoreDraft();
      this.applySceneryOptions(options);
    }
    this.loadConfig();
    this.loadSpotOptions();
  },

  // 第三周：从风物详情 / 风物墙 / 明信片工坊跳转过来时预填点位、校区与拍摄地点。
  // 同步携带 sceneryCampus，避免丽湖点位被粤海校区列表覆盖或清空。
  applySceneryOptions: function (options) {
    var source = options || {};
    var spotId = String(source.scenerySpotId || source.spotId || '');
    if (!/^[1-9]\d*$/.test(spotId)) return;
    var spotName = decodeQueryValue(source.scenerySpotName || source.spotName || '');
    var location = decodeQueryValue(source.campusLocation || '');
    var campus = String(source.sceneryCampus || source.campus || '').toUpperCase();
    var patch = { scenerySpotId: spotId, scenerySpotName: spotName };
    if (campus === 'LIHU' || campus === 'YUEHAI') patch.sceneryCampus = campus;
    // 从风物详情重新进入属于新的打卡：地点跟随所选风物，清除上次页面手动改地点的标记。
    this._locationManuallySet = false;
    if (location) patch.campusLocation = location;
    else if (spotName) patch.campusLocation = spotName;
    this.setData(patch);
  },

  syncSpotIndex: function (options, spotId) {
    var list = options || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].value === spotId) return i;
    }
    return -1;
  },

  loadSpotOptions: function () {
    var self = this;
    var generation = this._generation;
    // 每次加载点位使用独立代次：快速切换校区时，旧请求即使晚返回也不得覆盖新列表。
    var spotGeneration = (this._spotGeneration || 0) + 1;
    this._spotGeneration = spotGeneration;
    var campus = this.data.sceneryCampus;
    var stillCurrent = function () {
      return generation === self._generation
        && spotGeneration === self._spotGeneration
        && campus === self.data.sceneryCampus;
    };
    this.setData({ spotError: '' });
    return api.listScenerySpots({ campus: campus }).then(function (list) {
      if (!stillCurrent()) return;
      var options = toSpotOptions(list);
      var spotId = self.data.scenerySpotId;
      var index = spotId ? self.syncSpotIndex(options, spotId) : -1;
      // 旧入口只传点位 ID 未传校区时，按全量点位反查所属校区与名称，
      // 并只回填该校区的点位列表，避免 picker 串校区。
      if (spotId && index < 0 && !self.data.spotOptionsLoaded) {
        return api.listScenerySpots({}).then(function (all) {
          if (!stillCurrent()) return;
          var allOptions = toSpotOptions(all);
          var allIndex = self.syncSpotIndex(allOptions, spotId);
          if (allIndex < 0 || self.data.scenerySpotId !== spotId) {
            self.setData({ spotOptions: options, spotIndex: 0, spotOptionsLoaded: true });
            return;
          }
          var matched = allOptions[allIndex];
          var campusOptions = allOptions.filter(function (opt) { return opt.campus === matched.campus; });
          var campusIndex = self.syncSpotIndex(campusOptions, spotId);
          self.setData({
            sceneryCampus: matched.campus,
            spotOptions: campusOptions,
            spotIndex: campusIndex >= 0 ? campusIndex : 0,
            scenerySpotName: self.data.scenerySpotName || matched.label,
            spotOptionsLoaded: true
          });
        }).catch(function () {
          if (!stillCurrent()) return;
          self.setData({ spotOptions: options, spotIndex: 0, spotOptionsLoaded: true });
        });
      }
      var patch = { spotOptions: options, spotIndex: index >= 0 ? index : 0, spotOptionsLoaded: true };
      if (index >= 0 && !self.data.scenerySpotName) patch.scenerySpotName = options[index].label;
      self.setData(patch);
    }).catch(function (error) {
      if (!stillCurrent()) return;
      self.setData({ spotError: error.message || '风物点位加载失败', spotOptionsLoaded: true });
    });
  },

  onSceneryCampusChange: function (event) {
    if (this.data.mode === 'edit') return;
    var target = event && event.currentTarget ? event.currentTarget : {};
    var dataset = target.dataset || {};
    var value = String(dataset.campus || (event && event.detail && event.detail.value) || 'YUEHAI').toUpperCase();
    var campus = value === 'LIHU' ? 'LIHU' : 'YUEHAI';
    // 切校区清空已选点位，避免跨校区残留错误关联。
    var patch = {
      sceneryCampus: campus, scenerySpotId: '', scenerySpotName: '', spotIndex: 0,
      spotOptions: [], spotOptionsLoaded: false
    };
    if (this.data.scenerySpotId && !this._locationManuallySet) {
      Object.assign(patch, locationPatch(this.data.locations, ''));
    }
    this.setData(patch);
    return this.loadSpotOptions();
  },

  onScenerySpotChange: function (event) {
    if (this.data.mode === 'edit') return;
    var index = Number((event && event.detail && event.detail.value) || 0);
    var list = this.data.spotOptions || [];
    var selected = list[index];
    if (!selected || !selected.value) {
      // 空列表或无效索引不得清空已预填 / 已选中的点位，避免风物详情入口的关联丢失。
      return;
    }
    var patch = {
      scenerySpotId: selected.value,
      scenerySpotName: selected.label,
      spotIndex: index
    };
    // 切换风物时地点必须同步为新选定风物；只有用户手动改过「校园地点」才保留自定义地址。
    if (!this._locationManuallySet) Object.assign(patch, locationPatch(this.data.locations, selected.label));
    this.setData(patch);
  },

  onClearScenerySpot: function () {
    if (this.data.mode === 'edit') return;
    var patch = { scenerySpotId: '', scenerySpotName: '', spotIndex: 0 };
    if (!this._locationManuallySet) Object.assign(patch, locationPatch(this.data.locations, ''));
    this.setData(patch);
  },

  onCloseStampModal: function () {
    this.setData({ stampVisible: false, unlockedStamp: null });
    // 首次点亮风物的庆祝弹窗关闭后才真正返回首页/胶囊，
    // 否则会一直停在发布页的「发布成功，正在返回…」。
    return this.returnAfterPublish();
  },

  // 发布成功后返回首页（胶囊返回胶囊列表），用一次性标记防止重复跳转。
  returnAfterPublish: function () {
    if (this._returnedAfterPublish) return Promise.resolve();
    this._returnedAfterPublish = true;
    var locked = !!this._lockedAfterPublish;
    return Promise.resolve().then(function () {
      return locked && typeof api.openCapsules === 'function' ? api.openCapsules() : api.openHome();
    }).catch(function () {});
  },

  // 发布成功提示改为自定义顶部提示条，避免原生 toast 盖住首次盖章弹窗。
  showSuccessToast: function () {
    var self = this;
    if (this._successToastTimer) clearTimeout(this._successToastTimer);
    this.setData({ successToastVisible: true });
    this._successToastTimer = setTimeout(function () {
      self.setData({ successToastVisible: false });
      self._successToastTimer = null;
    }, 1800);
    // Node 测试环境勿让提示定时器挂起进程；小程序环境无 unref，忽略即可。
    if (this._successToastTimer && typeof this._successToastTimer.unref === 'function') {
      this._successToastTimer.unref();
    }
  },

  onGoPostcard: function () {
    var self = this;
    this._returnedAfterPublish = true;
    this.setData({ stampVisible: false, status: 'idle' });
    var stamp = this.data.unlockedStamp || {};
    var query = { spotId: stamp.spotId };
    if (stamp.spotName) query.spotName = stamp.spotName;
    return Promise.resolve().then(function () {
      var services = self.getHostServices();
      if (services && services.router && typeof services.router.openSceneryPostcard === 'function') {
        return services.router.openSceneryPostcard(query);
      }
      if (typeof api.openSceneryPostcard === 'function') return api.openSceneryPostcard(query);
      var url = '/modules/scenery/pages/postcard/index?spotId=' + encodeURIComponent(String(stamp.spotId || ''));
      if (stamp.spotName) url += '&spotName=' + encodeURIComponent(String(stamp.spotName));
      return wx.navigateTo ? wx.navigateTo({ url: url }) : true;
    }).catch(function () {});
  },

  onGoSceneryAlbum: function () {
    var self = this;
    this._returnedAfterPublish = true;
    this.setData({ stampVisible: false, status: 'idle' });
    return Promise.resolve().then(function () {
      var services = self.getHostServices();
      if (services && services.router && typeof services.router.openSceneryAlbum === 'function') {
        return services.router.openSceneryAlbum();
      }
      if (typeof api.openSceneryAlbum === 'function') return api.openSceneryAlbum();
      return wx.navigateTo ? wx.navigateTo({ url: '/modules/scenery/pages/album/index' }) : true;
    }).catch(function () {});
  },

  getHostServices: function () {
    try {
      if (typeof getApp === 'function') {
        var app = getApp({ allowDefault: true });
        if (app && app.globalData && app.globalData.services) return app.globalData.services;
      }
    } catch (error) { /* 非小程序环境忽略 */ }
    return null;
  },

  onHide: function () { if(this.data.status!=='success')this.saveDraft(); },
  scheduleDraft: function () {
    clearTimeout(this._draftTimer);
    this._draftTimer=setTimeout(()=>this.saveDraft(),500);
  },
  onUnload: function () {
    this._unloaded = true;
    clearTimeout(this._draftTimer);
    this._generation += 1;
    if (this._successToastTimer) { clearTimeout(this._successToastTimer); this._successToastTimer = null; }
    if (this.data.status !== 'success') this.saveDraft();
  },

  // 编辑模式回填已有印记
  loadPost: function (id) {
    var self = this;
    var generation = this._generation;
    return api.getPostV2(id).then(function (post) {
      if (generation !== self._generation) return;
      self._originalUnlockAt = post.unlockAt || "";
      self.setData({
        title: post.title, titleLength: post.title.length,
        content: post.content, contentLength: post.content.length,
        media: post.media || [],
        eventDate: post.eventDate || '',
        visibility: post.visibility || 'PUBLIC',
        unlockAt: post.unlockAt || '',
        isCapsule: !!post.unlockAt,
        tagIds: post.tags.map(function (tag) { return tag.id; }).filter(Boolean),
        mood: post.mood || '', campusLocation: post.campusLocation || '',
        // 第三周：编辑时回填已关联风物；后端不允许改点位，仅只读展示。
        scenerySpotId: post.scenerySpotId || '', scenerySpotName: post.scenerySpotName || ''
      });
      self.setData(circleOptions(self._circles || [], post.circleId || ''));
      self.refreshOptionSelection();
      self.syncCircleIndex();
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ error: error.message });
    });
  },

  refreshOptionSelection: function () {
    this.setData({
      tagOptions: model.decorateOptions(this.data.tags, this.data.tagIds),
      moodOptions: model.decorateOptions(this.data.moods, this.data.mood),
      locationOptions: model.decorateOptions(this.data.locations, this.data.campusLocation)
    });
  },

  draftFolder: function () {
    const id = this._draftKey.split(':').pop();
    if (!/^\d+$/.test(id) || !wx.env || !wx.env.USER_DATA_PATH || !wx.getFileSystemManager) return '';
    return wx.env.USER_DATA_PATH + '/post-draft-' + id;
  },

  persistImages: async function (items) {
    const folder = this.draftFolder();
    const copies = this._draftCopies || (this._draftCopies = new Map());
    const media = [];
    let warning = '';
    for (const item of items) {
      const path = item.path;
      if (!path || item.type === 'VIDEO' || remoteMedia(path) || path.startsWith('cloud://')) {
        media.push(item);
        continue;
      }
      try {
        if (!folder) throw Error();
        const fs = wx.getFileSystemManager();
        if (path.startsWith(folder + '/')) {
          fs.accessSync(path);
          media.push(item);
          continue;
        }
        if (!copies.has(path)) {
          try { fs.accessSync(folder); } catch (_) { fs.mkdirSync(folder); }
          const ext = (path.match(/\.(jpg|jpeg|png|webp|gif|heic|bmp)$/i) || ['.jpg'])[0];
          const target = folder + '/' + Date.now() + '-' + Math.random().toString(36).slice(2) + ext;
          copies.set(path, new Promise((resolve,reject) => {
            fs.copyFile({srcPath:path, destPath:target, success:()=>resolve(target), fail:reject});
          }));
        }
        const target = await copies.get(path);
        fs.accessSync(target);
        media.push({...item, path:target, url:item.url===path ? target : item.url});
      } catch (_) {
        copies.delete(path);
        warning = '部分图片未能保存到本地，请检查存储空间或重新选择图片';
        media.push(item);
      }
    }
    return {media,warning};
  },

  pruneDraftImages: function (media) {
    const folder = this.draftFolder();
    if (!folder) return;
    try {
      const fs = wx.getFileSystemManager();
      const keep = new Set(media.map(item => item.path));
      for (const file of fs.readdirSync(folder)) {
        const path = folder + '/' + file;
        if (/^\d+-[a-z0-9]+\.[a-z]+$/i.test(file) && !keep.has(path)) {
          fs.unlinkSync(path);
          if (this._draftCopies) this._draftCopies.clear();
        }
      }
    } catch (_) { /* 目录尚未创建，或下次保存时再清理 */ }
  },

  saveDraft: async function () {
    if (!this._draftKey || this.data.mode==='edit' || this.data.status==='success')return;
    if(!this.data.title && !this.data.content && !this.data.media.length){this.clearDraft();return;}
    try {
      const revision = Date.now() + '-' + Math.random();
      const media = this.data.media.slice();
      const draft = {
        revision,
        isCapsule:this.data.isCapsule,
        title: this.data.title, content: this.data.content,
        media, eventDate: this.data.eventDate,
        visibility: this.data.visibility, circleId: this.data.circleId,
        unlockAt: this.data.unlockAt, tagIds: this.data.tagIds,
        mood: this.data.mood, campusLocation: this.data.campusLocation,
        locationManuallySet: !!this._locationManuallySet,
        scenerySpotId: this.data.scenerySpotId, scenerySpotName: this.data.scenerySpotName
      };
      // 先保留文字和临时路径，复制完成后仅更新同一版本。
      wx.setStorageSync(this._draftKey, draft);
      if (media.length) {
        const saved = await this.persistImages(media);
        const current = wx.getStorageSync(this._draftKey);
        if (!current || current.revision !== revision) {
          if (!current) this.pruneDraftImages([]);
          return;
        }
        wx.setStorageSync(this._draftKey, {...draft, media:saved.media});
        if (!this._unloaded) this.setData({draftWarning:saved.warning});
        this.pruneDraftImages(saved.media);
      } else this.pruneDraftImages([]);
    } catch (error) { this.setData({draftWarning:'本地草稿保存失败，离开前请备份正文'}); }
  },

  restoreDraft: function () {
    try {
      if(!this._draftKey)return;
      var draft = wx.getStorageSync(this._draftKey);
      if (!draft || (!draft.title && !draft.content && !(draft.media||[]).length)) return;
      const original = Array.isArray(draft.media) ? draft.media : [];
      const available = original.filter(item => {
        const path = item.path || item.url;
        if (!path) return false;
        if (remoteMedia(path) || path.startsWith('cloud://') || !wx.getFileSystemManager) return true;
        try { wx.getFileSystemManager().accessSync(path); return true; }
        catch (_) { return false; }
      });
      this.setData({
        draftWarning: available.length < original.length ? '部分本地图片或视频已失效，请重新选择后发布' : '',
        title: draft.title || '', titleLength: (draft.title || '').length,
        content: draft.content || '', contentLength: (draft.content || '').length,
        media: available, eventDate: draft.eventDate || '',
        visibility: draft.visibility || 'PUBLIC', circleId: draft.circleId || '',
        unlockAt: draft.unlockAt || '', isCapsule: draft.isCapsule===undefined?!!draft.unlockAt:!!draft.isCapsule,
        tagIds: draft.tagIds || [], mood: draft.mood || '',
        campusLocation: draft.campusLocation || '',
        scenerySpotId: draft.scenerySpotId || '', scenerySpotName: draft.scenerySpotName || ''
      });
      // 新草稿记录选择来源，旧草稿才按地点和风物名推断。
      this._locationManuallySet = typeof draft.locationManuallySet === 'boolean'
        ? draft.locationManuallySet
        : !!(draft.campusLocation && draft.campusLocation !== draft.scenerySpotName);
    } catch (error) { /* 忽略损坏的草稿 */ }
  },

  clearDraft: function () {
    if(!this._draftKey||this.data.mode==='edit')return;
    clearTimeout(this._draftTimer);
    try { wx.removeStorageSync(this._draftKey); this.pruneDraftImages([]); } catch (error) { /* 忽略 */ }
  },

  loadConfig: function () {
    var self = this;
    var generation = this._generation;
    // 圈子列表单独兜底：即使失败也不影响标签/心情/地点配置加载。
    var circlesPromise = (typeof api.loadCircles === 'function' ? api.loadCircles() : Promise.resolve([]))
      .then(function (circles) { return Array.isArray(circles) ? circles : []; })
      .catch(function () { return []; });
    return Promise.all([api.loadConfig(), circlesPromise]).then(function (all) {
      if (generation !== self._generation) return;
      var config = all[0] || {};
      // 第 0 项是「不加入圈子」，保证可取消；真正圈子从索引 1 开始。
      var options = [{ value: '', label: '不加入圈子' }].concat(
        all[1].filter(function (item) { return item && item.value; })
      );
      self.setData({
        tags: config.tags || [], moods: config.moods || [], locations: config.locations || [],
        circleOptions: options
      });
      self.syncCircleIndex();
      self.refreshOptionSelection();
      if (!self.data.tags.length && !self.data.moods.length && !self.data.locations.length) {
        self.setData({ configError: '标签、心情和地点配置尚未接入；可先发布不带选项的印记。' });
      }
    }).catch(function (error) {
      if (generation === self._generation) self.setData({ configError: error.message });
    });
  },

  // 由当前 circleId 反查 picker 索引（WXML 不能调用方法，需预计算）。
  syncCircleIndex: function () {
    var list = this.data.circleOptions || [];
    var id = String(this.data.circleId || '');
    var index = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (String(list[i].value) === id) { index = i; break; }
    }
    var label = id ? (list[index] && list[index].label) || '' : '';
    if (this.data.circleIndex !== index || this.data.circleLabel !== label) {
      this.setData({ circleIndex: index, circleLabel: label });
    }
  },

  loadCircles: function () {
    var self = this;
    var generation = this._generation;
    return (typeof api.loadCircles === 'function' ? api.loadCircles() : Promise.resolve([]))
      .then(function (circles) {
        if (generation !== self._generation) return;
        self._circles = circles || [];
        self.setData(circleOptions(self._circles, self.data.circleId));
        self.syncCircleIndex();
      });
  },

  onTitleInput: function (event) {
    this.scheduleDraft();
    var value = event.detail.value || '';
    this.setData({ title: value, titleLength: value.length });
  },
  onContentInput: function (event) {
    this.scheduleDraft();
    var value = event.detail.value || '';
    this.setData({ content: value, contentLength: value.length });
  },
  onMediaChange: function (event) {
    this.scheduleDraft();
    var detail = event.detail || {};
    var media = detail.media || (detail.path ? [{ path: detail.path, type: 'IMAGE', size: detail.size || 0 }] : []);
    this.setData({
      media: media, failedMedia:0,
      imagePath: detail.path !== undefined ? detail.path : (media[0] ? media[0].path : ''),
      imageSize: detail.size !== undefined ? detail.size : 0,
      error: ''
    });
  },
  onMediaError: function (event) {
    this.setData({ error: event.detail.message || '选择媒体失败' });
  },
  // 第一周单图接口的兼容别名
  onImageChange: function (event) { this.onMediaChange(event); },
  onImageError: function (event) { this.onMediaError(event); },
  onEventDateChange: function (event) {
    var value = String((event && event.detail && event.detail.value) || '');
    // 事件发生日期不能晚于今天（picker 已限制 end，这里防脚本/脏数据绕过）。
    if (value && this.data.maxEventDate && value > this.data.maxEventDate) {
      wx.showToast({ title: '事件发生日期不能晚于今天', icon: 'none' });
      return;
    }
    this.setData({ eventDate: value });
  },
  onVisibilityChange: function (event) {
    // picker 的 detail.value 是选项索引，不是可见性字符串；按索引取对应 value。
    // 非法索引保持当前选中值不变，避免误回落为 PUBLIC。
    var option = pickerOption(this.data.visibilityOptions || [], event);
    if (option && option.value) this.setData({ visibility: option.value });
  },
  onCircleChange: function (event) {
    // picker 的 detail.value 是索引；按索引取选项的真实 value（真实圈子 ID）。
    var index = Number((event && event.detail && event.detail.value) || 0);
    var options = this.data.circleOptions || [];
    if (index < 0 || index >= options.length) index = 0;
    var selected = options[index] || {};
    this.setData({
      circleIndex: index,
      circleId: selected.value || '',
      circleLabel: selected.value ? selected.label || '' : ''
    });
  },
  onCapsuleToggle: function (event) {
    var checked = event.detail.value;
    if (Array.isArray(checked)) checked = checked.length > 0;
    this.setData({ isCapsule: !!checked, unlockAt: checked ? this.data.unlockAt : '' });
  },
  onUnlockAtChange: function (event) {
    var value = String((event && event.detail && event.detail.value) || '');
    // 胶囊开启必须晚于今天（picker 已限制 start，这里防绕过）。
    if (value && this.data.minUnlockDate && value < this.data.minUnlockDate) {
      wx.showToast({ title: '开启时间需晚于今天', icon: 'none' });
      return;
    }
    this.setData({ unlockAt: value });
  },
  onTagsChange: function (event) {
    var values = event.detail.values || [];
    this.setData({ tagIds: values, tagOptions: model.decorateOptions(this.data.tags, values) });
  },
  onMoodChange: function (event) {
    var value = event.detail.value || '';
    this.setData({ mood: value, moodOptions: model.decorateOptions(this.data.moods, value) });
  },
  onLocationChange: function (event) {
    var value = event.detail.value || '';
    this._locationManuallySet = true;
    this.setData(locationPatch(this.data.locations, value));
  },

  onOpenPolish: function () {
    if (!String(this.data.title || '').trim() && !String(this.data.content || '').trim()) {
      wx.showToast({ title: '请先写一点标题或正文草稿', icon: 'none' });
      return;
    }
    this.setData({ polishVisible: true, error: '' });
  },

  onClosePolish: function () {
    this.setData({ polishVisible: false });
  },

  onApplyPolish: function (event) {
    var detail = (event && event.detail) || {};
    var nextTitle = detail.polishedTitle || this.data.title;
    var nextContent = detail.polishedContent || this.data.content;
    var nextMood = detail.recommendedMood || this.data.mood;
    // 兼容两种润色返回：公共组件给 recommendedTags（对象数组），第二周接口给 tagIds（ID 数组）。
    var nextTagIds = this.data.tagIds.slice();
    var recTags = Array.isArray(detail.recommendedTags) ? detail.recommendedTags : [];
    var availableTags = Array.isArray(this.data.tags) ? this.data.tags : [];

    if (!recTags.length && Array.isArray(detail.tagIds) && detail.tagIds.length) {
      nextTagIds = detail.tagIds.map(String).filter(function (id) { return !!id; }).slice(0, 5);
    }

    if (recTags.length && availableTags.length) {
      var matched = [];
      for (var i = 0; i < recTags.length && matched.length < 5; i += 1) {
        var rec = recTags[i] || {};
        var recId = rec.id ? String(rec.id) : '';
        var recName = rec.name ? String(rec.name).toLowerCase() : '';
        for (var j = 0; j < availableTags.length; j += 1) {
          var opt = availableTags[j];
          var optVal = String(opt.value || '');
          var optLabel = String(opt.label || '').toLowerCase();
          if ((recId && optVal === recId) || (recName && optLabel === recName)) {
            if (matched.indexOf(optVal) === -1) matched.push(optVal);
            break;
          }
        }
      }
      if (matched.length) nextTagIds = matched;
    }

    this.setData({
      title: nextTitle,
      titleLength: String(nextTitle || '').length,
      content: nextContent,
      contentLength: String(nextContent || '').length,
      mood: nextMood,
      moodOptions: model.decorateOptions(this.data.moods, nextMood),
      tagIds: nextTagIds,
      tagOptions: model.decorateOptions(this.data.tags, nextTagIds),
      polishVisible: false
    });
    wx.showToast({ title: '已采用拾光润色建议', icon: 'none' });
  },

  onSubmit: function () {
    var self = this;
    if (this.data.submitting || this.data.uploading || this.data.status==='success') return;
    if(this.data.imageOnly && this.data.media.some(m=>m.type==='VIDEO' && !remoteMedia(m.path||m.url))){
      this.setData({error:'当前云端仅支持上传图片，请移除草稿中的本地视频后再发布'});return;
    }
    this.setData({ error: '', status: 'validating',failedMedia:0 });
    var draft;
    try {
      draft = week2.validateDraft(Object.assign({}, this.data, {
        isCapsule: this.data.isCapsule,
        unlockAt: this.data.isCapsule ? this.data.unlockAt : '',
        now: Date.now(),
        scenerySpotId: this.data.scenerySpotId,
        existingUnlockAt: this.data.mode === "edit" ? this._originalUnlockAt : ""
      }));
    } catch (error) {
      this.setData({ error: error.message, status: 'error' });
      return;
    }

    // 上传缓存：同一本地路径只在会话内上传一次，失败重试不会重复产生媒体。
    if (!this._uploaded) this._uploaded = {};
    var uploaded = this._uploaded;
    // 防御：旧版 model 归一化结果可能没有 media 字段，按 imagePath 补一个图片项。
    var media = Array.isArray(draft.media) ? draft.media : [];
    if (!media.length && draft.imagePath) {
      media = [{ path: draft.imagePath, type: 'IMAGE', size: draft.imageSize || 0, sortOrder: 0 }];
    }
    // 编辑回填的媒体 path 可能是远端 URL，统一取 path/url 并把已上传地址写入缓存，避免重复上传。
    media = media.map(function (item) { return Object.assign({}, item, { path: item.path || item.url }); });
    media.forEach(function (item) { if (remoteMedia(item.path)) uploaded[item.path] = item.url || item.path; });
    var pending = media.filter(function (item) { return !uploaded[item.path]; });
    this.setData({
      uploadDone:media.length-pending.length, uploadTotal:media.length, submitting: true, uploading: pending.length > 0,
      status: pending.length ? 'uploading' : 'submitting'
    });

    // 兼容第一周 stub：只提供 uploadImage 时走单图上传，否则走第二周媒体上传。
    function uploadOne(item) {
      if (typeof api.uploadMedia === 'function') {
        return api.uploadMedia(item.path, item.type).then(function (result) {
          return { path: item.path, url: result.url || '', type: item.type };
        });
      }
      return api.uploadImage(item.path).then(function (url) {
        return { path: item.path, url: url, type: item.type };
      });
    }

    return Promise.resolve()
      .then(function () {
        if (!pending.length) return media.map(function (item) { return { path: item.path, url: uploaded[item.path], type: item.type }; });
        return pending.reduce(function (chain, item) {
          return chain.then(function (acc) {
            return uploadOne(item).then(function (result) {
              uploaded[item.path] = result.url;
              self.setData({uploadDone:self.data.uploadDone+1});
              acc.push(result);
              return acc;
            }).catch(function(err){self.setData({failedMedia:media.indexOf(item)+1});throw err;});
          });
        }, Promise.resolve([])).then(function (newResults) {
          return media.map(function (item) { return uploaded[item.path] || (item.url || ''); })
            .map(function (url, index) { return { path: media[index].path, url: url, type: media[index].type }; });
        });
      })
      .then(function (urls) {
        self.setData({ uploading: false, status: 'submitting' });
        // 兼容第一周 model：无第二周 toPayload 时按旧字段生成发布体。
        var firstUrl = '';
        for (var u = 0; u < urls.length; u += 1) {
          if (urls[u] && /^https?:\/\//.test(urls[u].url || '')) { firstUrl = urls[u].url; break; }
        }
        var payload = typeof week2.toPayload === 'function'
          ? week2.toPayload(draft, urls)
          : model.toCreatePayload(draft, firstUrl);
        if (self.data.mode === 'edit') {
          return api.updatePost(self.data.postId, payload);
        }
        return api.createPost(payload);
      })
      .then(function (post) {
        self.setData({ submitting: false, status: 'success' });
        if(self.data.mode!=='edit')self.clearDraft();
        self._lockedAfterPublish = !!(post && post.locked);
        self._returnedAfterPublish = false;
        // 第三周：首次点亮风物时先展示盖章庆祝窗，关闭后再返回首页/胶囊。
        var stamp = (post && post.newlyUnlockedStamp) || null;
        self.showSuccessToast();
        if (stamp && stamp.spotId) {
          self.setData({ stampVisible: true, unlockedStamp: stamp });
          return post;
        }
        return self.returnAfterPublish().then(function () { return post; });
      })
      .catch(function (error) {
        // 失败保留草稿与已上传地址，用户可直接重试。
        self.setData({ submitting: false, uploading: false, status: 'error', error: error.message });
      });
  }
});
