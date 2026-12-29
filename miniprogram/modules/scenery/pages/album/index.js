const { getServices } = require('../../../../app');
const sceneryModel = require('../../../../services/scenery');

const MONTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

// 3D 渐变旋转木马参数：相较默认 28° 主动收小摆幅，滑动切换时明信片只轻微偏转。
const CAROUSEL = {
  stepRpx: 330,
  maxRotationDeg: 9,
  clampRotationDeg: 14,
  depthRpx: 44,
  scaleStep: 0.05,
  minScale: 0.9,
  visibleOffset: 2,
  dragMaxPx: 36,
  dragFactor: 0.18,
  swipeThresholdPx: 40
};
const GLOW_PALETTES = [
  { from: '#f2d7a0', to: '#f7e9cc' },
  { from: '#d7e4c5', to: '#eef2e2' },
  { from: '#f3cdc4', to: '#fae7df' },
  { from: '#cadde8', to: '#e7f0f5' },
  { from: '#e3d5ec', to: '#f3eaf8' }
];

function glowPaletteFor(postcard) {
  const key = String((postcard && (postcard.spotName || postcard.stampLabel || postcard.id)) || '');
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return GLOW_PALETTES[hash % GLOW_PALETTES.length];
}

function buildCarouselCards(postcards, activeIndex) {
  const list = Array.isArray(postcards) ? postcards : [];
  const center = Math.max(0, Math.min(Number(activeIndex) || 0, list.length - 1));
  return list.map((card, index) => {
    const offset = index - center;
    const abs = Math.abs(offset);
    const visible = abs <= CAROUSEL.visibleOffset;
    const rotation = Math.max(-CAROUSEL.clampRotationDeg,
      Math.min(CAROUSEL.clampRotationDeg, -offset * CAROUSEL.maxRotationDeg));
    const scale = Math.max(CAROUSEL.minScale, 1 - abs * CAROUSEL.scaleStep);
    const translateX = offset * CAROUSEL.stepRpx;
    const translateZ = -abs * CAROUSEL.depthRpx;
    const opacity = !visible ? 0 : (abs === 2 ? 0.42 : (abs === 1 ? 0.78 : 1));
    return Object.assign({}, card, {
      center: offset === 0,
      offset,
      // 水平位移走布局，避免微信里 transform 只改画面、点击区域仍叠在中间。
      marginLeft: -230 + translateX,
      transform: 'translateZ(' + translateZ + 'rpx) rotateY('
        + rotation + 'deg) scale(' + scale.toFixed(2) + ')',
      opacity,
      zIndex: visible ? 20 - abs : 0,
      filter: abs >= 2 ? 'blur(2px)' : 'none',
      pointerEvents: visible ? 'auto' : 'none'
    });
  });
}

function glowStyleFor(postcard) {
  const palette = glowPaletteFor(postcard);
  return 'radial-gradient(circle at 50% 48%, ' + palette.from + ' 0%, '
    + palette.to + ' 50%, rgba(247, 243, 232, 0) 78%)';
}

function walk(spots){
  const candidates=spots.slice().sort((a,b)=>Number(a.stamped)-Number(b.stamped)||Number(b.inSeason)-Number(a.inSeason))
  const stops=candidates.splice(0,1)
  while(candidates.length&&stops.length<4){
    const from=stops[stops.length-1]
    const cost=s=>Math.hypot(s.mapX-from.mapX,s.mapY-from.mapY)+(s.stamped?30:0)-(s.inSeason?8:0)
    candidates.sort((a,b)=>cost(a)-cost(b))
    stops.push(candidates.shift())
  }
  return stops
}
Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    mapStyle: '3d', map3dAvailable: true,
    viewMode: 'map', // map | grid | postcards
    campus: 'YUEHAI',night:false,passport:false,stops:[],stampRows:[],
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
    postcardLayout: 'grid', // grid | carousel，默认保留原网格呈现
    carouselIndex: 0,
    carouselCards: [],
    carouselGlow: '',
    carouselDrag: 0,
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
  toggleNight(){this.setData({night:!this.data.night});},
  togglePassport(){this.setData({passport:!this.data.passport});},
  on3dSelect(event){return this.onSelectPin({currentTarget:{dataset:{id:event.detail.id}}});},

  onMapError() {
    this.setData({ mapLoadError: true });
  },

  filterVisits(event){
    const visits=event.currentTarget.dataset.visits;
    this.setData({visits,selectedSpot:null});
    this.applyVisits(this.allSpots || []);
  },
  applyVisits(all){
    const mode=this.data.visits;
    const spots=all.filter(s=>mode==='visited'?s.stamped:mode==='next'?!s.stamped:true);
    const footprints=all.filter(s=>s.stamped).sort((a,b)=>String(b.stampedAt||'').localeCompare(String(a.stampedAt||'')))
      .map(s=>({id:s.id,name:s.name,date:(s.stampedAt||'').slice(0,10)}));
    const selected=spots.find(s=>s.id===(this.data.selectedSpot||{}).id)||spots.find(s=>s.inSeason)||spots[0]||null;
    this.setData({spots,footprints,selectedSpot:selected,stops:walk(spots),
      stampRows:all.map(s=>({id:s.id,label:s.stampLabel||s.name,stamped:s.stamped,date:(s.stampedAt||'已点亮').slice(0,10)}))});
  },
  loadSpots() {
    const serial=this.spotVersion=(this.spotVersion||0)+1;
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.listSpots({
      campus: this.data.campus,
      category: this.data.category,
      month: this.data.selectedMonth || undefined,
      inSeasonOnly: this.data.inSeasonOnly
    }).then((res) => {
      if(serial!==this.spotVersion)return;
      this.allSpots=res.items;
      this.setData({totalCount:res.totalCount,unlockedCount:res.unlockedCount,progressPercent:res.progressPercent});
      this.applyVisits(res.items);
    }).catch((err) => {
      if(serial===this.spotVersion)this.setData({error:err.message||'加载失败，请重试'});
    }).finally(() => {
      if(serial===this.spotVersion)this.setData({loading:false});
    });
  },

  loadMyPostcards() {
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.listMyPostcards({ page: 1, size: 30 })
      .then((res) => {
        const items = Array.isArray(res.items) ? res.items : [];
        const carouselIndex = Math.min(this.data.carouselIndex, Math.max(0, items.length - 1));
        this.setData({
          myPostcards: items,
          postcardsLoaded: true,
          carouselIndex,
          carouselDrag: 0
        });
        this.updateCarousel();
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
    this.previewPostcardAt(url);
  },

  previewPostcardAt(url) {
    if (!url || typeof wx === 'undefined' || !wx.previewImage) return;
    const urls = this.data.myPostcards.map((p) => p.imageUrl).filter(Boolean);
    require('../../../../services/cloud-images').preview({ current: url, urls: urls.length ? urls : [url] });
  },

  // 明信片呈现方式：网格（原样保留） / 旋转（3D 渐变旋转木马）
  onPostcardLayoutChange(event) {
    const value = event && event.detail && event.detail.value;
    if (value !== 'grid' && value !== 'carousel') return;
    if (value === this.data.postcardLayout) return;
    this.setData({ postcardLayout: value, carouselDrag: 0 });
    if (value === 'carousel') this.updateCarousel();
  },

  updateCarousel() {
    const cards = buildCarouselCards(this.data.myPostcards, this.data.carouselIndex);
    const center = cards[this.data.carouselIndex] || cards[0] || null;
    this.setData({
      carouselCards: cards,
      carouselGlow: center ? glowStyleFor(center) : ''
    });
  },

  setCarouselIndex(index) {
    const max = Math.max(0, this.data.myPostcards.length - 1);
    const next = Math.max(0, Math.min(max, Number(index) || 0));
    if (next === this.data.carouselIndex) return;
    this.setData({ carouselIndex: next });
    this.updateCarousel();
  },

  onCarouselCardTap(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (index !== this.data.carouselIndex) {
      this.setCarouselIndex(index);
      return;
    }
    const card = this.data.myPostcards[index];
    if (card) this.previewPostcardAt(card.imageUrl);
  },

  onCarouselTouchStart(event) {
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    this._carouselTouch = { x: touch.clientX, y: touch.clientY };
  },

  onCarouselTouchMove(event) {
    const start = this._carouselTouch;
    const touch = event.touches && event.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) <= Math.abs(dy)) return;
    const drag = Math.max(-CAROUSEL.dragMaxPx, Math.min(CAROUSEL.dragMaxPx, dx * CAROUSEL.dragFactor));
    if (Math.abs(drag - this.data.carouselDrag) > 0.5) this.setData({ carouselDrag: drag });
  },

  onCarouselTouchEnd(event) {
    const start = this._carouselTouch;
    this._carouselTouch = null;
    const touch = event.changedTouches && event.changedTouches[0];
    if (start && touch) {
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= CAROUSEL.swipeThresholdPx) {
        this.setCarouselIndex(this.data.carouselIndex + (dx < 0 ? 1 : -1));
      }
    }
    if (this.data.carouselDrag !== 0) this.setData({ carouselDrag: 0 });
  },

  onCarouselTouchCancel() {
    this._carouselTouch = null;
    if (this.data.carouselDrag !== 0) this.setData({ carouselDrag: 0 });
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
