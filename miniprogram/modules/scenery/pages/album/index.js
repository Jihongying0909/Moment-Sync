const { getServices } = require('../../../../app');
const sceneryModel = require('../../../../services/scenery');

const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

Page({
  data: {
    mapStyle: '3d', map3dAvailable: true,
    viewMode: 'map', // map | grid | postcards
    campus: 'YUEHAI',
    campuses: sceneryModel.CAMPUSES,
    category: '',
    categories: sceneryModel.CATEGORIES,
    selectedMonth: 0, // 0 表示全部月份
    months: MONTHS,
    inSeasonOnly: false,
    mapUrl: '',
    mapLoadError: false,
    totalCount: 20,
    unlockedCount: 0,
    progressPercent: 0,
    spots: [],
    selectedSpot: null,
    myPostcards: [],
    postcardsLoaded: false,
    loading: false,
    error: ''
  },

  onLoad(options) {
    const campus = options && options.campus ? String(options.campus).toUpperCase() : 'YUEHAI';
    const tab = options && options.tab ? String(options.tab) : 'map';
    const validCampus = campus === 'LIHU' ? 'LIHU' : 'YUEHAI';
    const validTab = ['map', 'grid', 'postcards'].includes(tab) ? tab : 'map';
    const { scenery } = getServices();
    this.setData({
      campus: validCampus,
      viewMode: validTab,
      mapUrl: scenery.getMapUrl(validCampus)
    });
  },

  onShow() {
    if (this.data.viewMode === 'postcards') {
      this.loadMyPostcards();
    } else {
      this.loadSpots();
    }
  },

  onPullDownRefresh() {
    const task = this.data.viewMode === 'postcards' ? this.loadMyPostcards() : this.loadSpots();
    Promise.resolve(task).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchView(event) {
    const mode = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode;
    if (!mode || mode === this.data.viewMode) return;
    this.setData({ viewMode: mode, error: '' });
    if (mode === 'postcards') {
      this.loadMyPostcards();
    } else if (this.data.spots.length === 0) {
      this.loadSpots();
    }
  },

  onSwitchCampus(event) {
    const campus = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.campus;
    if (!campus || campus === this.data.campus) return;
    const { scenery } = getServices();
    this.setData({
      campus,
      mapUrl: scenery.getMapUrl(campus),
      mapLoadError: false,
      selectedSpot: null
    });
    this.loadSpots();
  },

  onSelectCategory(event) {
    const category = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.category) || '';
    if (category === this.data.category) return;
    this.setData({ category, selectedSpot: null });
    this.loadSpots();
  },

  onSelectMonth(event) {
    const raw = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.month;
    const month = Number(raw) || 0;
    if (month === this.data.selectedMonth) return;
    this.setData({ selectedMonth: month, inSeasonOnly: false, selectedSpot: null });
    this.loadSpots();
  },

  onToggleInSeason() {
    const next = !this.data.inSeasonOnly;
    this.setData({
      inSeasonOnly: next,
      selectedMonth: next ? 0 : this.data.selectedMonth,
      selectedSpot: null
    });
    this.loadSpots();
  },

  onMapStyle(event) {const style=event.currentTarget.dataset.style;if(style==='flat'||(style==='3d'&&this.data.map3dAvailable))this.setData({mapStyle:style});},
  on3dUnavailable(){this.setData({map3dAvailable:false,mapStyle:'flat'});wx.showToast({title:'当前设备使用平面地图',icon:'none'});},
  on3dSelect(event){return this.onSelectPin({currentTarget:{dataset:{id:event.detail.id}}});},

  onMapError() {
    this.setData({ mapLoadError: true });
  },

  loadSpots() {
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.listSpots({
      campus: this.data.campus,
      category: this.data.category,
      month: this.data.selectedMonth || undefined,
      inSeasonOnly: this.data.inSeasonOnly
    }).then((res) => {
      const currentSelectedId = this.data.selectedSpot && this.data.selectedSpot.id;
      const matchedSelected = currentSelectedId
        ? res.items.find((item) => item.id === currentSelectedId)
        : (res.items.find((item) => item.inSeason) || res.items[0] || null);
      this.setData({
        totalCount: res.totalCount,
        unlockedCount: res.unlockedCount,
        progressPercent: res.progressPercent,
        spots: res.items,
        selectedSpot: matchedSelected
      });
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载校园风物集章册失败，请稍后重试' });
    }).finally(() => {
      this.setData({ loading: false });
    });
  },

  loadMyPostcards() {
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.listMyPostcards({ page: 1, size: 30 })
      .then((res) => {
        this.setData({
          myPostcards: res.items,
          postcardsLoaded: true
        });
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '加载我的明信片失败，请稍后重试' });
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  onSelectPin(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    const found = this.data.spots.find((item) => item.id === id);
    if (found) {
      this.setData({ selectedSpot: found });
    }
  },

  onOpenSpotDetail(event) {
    const id = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id)
      || (this.data.selectedSpot && this.data.selectedSpot.id);
    if (!id) return;
    const { router } = getServices();
    Promise.resolve(router.openScenerySpot(id)).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开风物墙', icon: 'none' });
      }
    });
  },

  onOpenPostcardWorkshop(event) {
    const spotId = (event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id)
      || (this.data.selectedSpot && this.data.selectedSpot.id)
      || '';
    const { router } = getServices();
    return router.openSceneryPostcard(spotId ? { spotId } : {});
  },

  onPreviewPostcard(event) {
    const url = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.url;
    if (!url || typeof wx === 'undefined' || !wx.previewImage) return;
    const urls = this.data.myPostcards.map((p) => p.imageUrl).filter(Boolean);
    require('../../../../services/cloud-images').preview({ current: url, urls: urls.length ? urls : [url] });
  },

  onAskSeasonAgent() {
    const { router } = getServices();
    const campusLabel = this.data.campus === 'LIHU' ? '丽湖校区' : '粤海校区';
    const month = this.data.selectedMonth || (new Date().getMonth() + 1);
    return router.openAgentChat(`${month}月深大${campusLabel}哪里最出片？`);
  },

  onRetry() {
    if (this.data.viewMode === 'postcards') return this.loadMyPostcards();
    return this.loadSpots();
  }
});
