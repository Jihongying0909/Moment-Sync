const memoryApi = require('../../services/client');

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    activeView: 'archive',
    notebook:null, calendar:[], dayPosts:[], picked:'', month:'', badges:[],
    film:[], frame:0, playing:false, speeds:['3 秒','4.5 秒','7 秒'], speed:1,
    viewTitles: {'archive': '时光轴', 'calendar': '拾光日历', 'footprint': '个人足迹', 'badges': '我的徽章', 'film': '时光放映机', 'mood': '心情统计', 'favorites': '收藏回响'},
    views: [
      { key: 'archive', label: '时光轴' },
      { key: 'calendar', label: '拾光日历' },
      { key: 'footprint', label: '个人足迹' },
      { key: 'badges', label: '我的徽章' },
      { key: 'film', label: '时光放映机' },
      { key: 'mood', label: '心情统计' },
      { key: 'favorites', label: '收藏回响' }
    ],
    selectedYear: '',
    startDate: '',
    endDate: '',
    availableYears: [],
    totalCount: 0,
    onThisDay: [],
    groups: [],
    moodStats: [],
    footprints: [],
    favorites: [],
    favoritesLoaded: false,
    loading: false,
    error: ''
  },

  onLoad(options) {
    const initialView = options && options.view;
    if (initialView && ['archive', 'mood', 'footprint', 'favorites','calendar','badges','film'].includes(initialView)) {
      this.setData({ activeView: initialView });
    }
    this.loadTimeline();
    if (this.data.activeView === 'favorites') {
      this.loadFavorites();
    }
  },

  onPullDownRefresh() {
    const task = this.data.activeView === 'favorites' ? this.loadFavorites() : this.loadTimeline();
    Promise.resolve(task).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchView(event) {
    const key = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.key;
    if (!key || key === this.data.activeView) return;
    this.setData({ activeView: key, error: '',playing:false });
    if(['calendar','badges','film'].includes(key)&&(this.data.selectedYear||this.data.startDate||this.data.endDate))this.onClearDateFilter();
    if (key === 'favorites' && !this.data.favoritesLoaded) {
      this.loadFavorites();
    }
  },

  prepareNotebook(data){
    const stats=data.notebook;
    const posts=data.groups.reduce((a,g)=>a.concat(g.items||[]),[]);
    this.days={};
    for(const p of posts){
      const day=String(p.eventDate||p.createdAt||p.displayDate||'').slice(0,10);
      if(day)(this.days[day]||(this.days[day]=[])).push(p);
    }
    const film=posts.filter(p=>p.imageUrl).reverse().map(({id,title,imageUrl,displayDate,campusLocation})=>({id,title,imageUrl,displayDate,campusLocation}));
    const badges=[['初次落笔',posts.length,1],['三日晴',stats&&stats.longest,3],['光影收藏家',film.length,10],['校园漫游家',stats&&stats.places,10],['回声信箱',stats&&stats.comments,20],['四季手账',stats&&stats.months,12]]
      .filter(r=>r[1]!=null).map(([name,n,goal])=>({name,n,goal,earned:n>=goal,progress:Math.min(100,100*n/goal)}));
    this.setData({notebook:stats||null,film,badges,frame:0,playing:false});
    const now=new Date();
    this.today=stats&&stats.today||[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    const dates=Object.keys(this.days).sort();
    this.pickDay(dates.find(d=>d===this.today)||dates.pop()||this.today);
  },
  pickDay(day){
    const [y,m]=day.split('-').map(Number);
    const month=day.slice(0,7);
    const offset=(new Date(y,m-1,1).getDay()+6)%7;
    const count=new Date(y,m,0).getDate();
    const calendar=Array.from({length:offset+count},(_,i)=>{
      const num=i-offset+1;
      if(num<1)return {id:'blank'+i};
      const id=month+'-'+String(num).padStart(2,'0');
      const rows=this.days[id]||[],photo=rows.find(p=>p.imageUrl);
      return {id,num,count:rows.length,photo:photo&&photo.imageUrl||''};
    });
    this.setData({month,calendar,picked:day,dayPosts:this.days[day]||[]});
  },
  chooseDay(e){const day=e.currentTarget.dataset.day;if(day)this.pickDay(day);},
  moveMonth(e){
    const step=Number(e.currentTarget.dataset.step);
    if(!step)return this.pickDay(this.today);
    const [y,m]=this.data.month.split('-').map(Number);
    const date=new Date(y,m-1+step,1);
    const prefix=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
    this.pickDay(Object.keys(this.days).find(d=>d.startsWith(prefix))||prefix+'-01');
  },
  stepFilm(event) {
    const count = this.data.film.length;
    const step = Number(event.currentTarget.dataset.step);
    if (count > 1 && Math.abs(step) === 1) {
      this.setData({ frame: (this.data.frame + step + count) % count });
    }
  },
  toggleFilm(){if(this.data.film.length<2)return;this.setData({playing:!this.data.playing});},
  filmChange(e){this.setData({frame:e.detail.current});},
  speedChange(e){this.setData({speed:Number(e.detail.value)});},
  onHide(){this.setData({playing:false});},
  onSelectYear(event) {
    const year = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.year;
    const nextYear = year === this.data.selectedYear ? '' : (year || '');
    this.setData({ selectedYear: nextYear, startDate: '', endDate: '' });
    this.loadTimeline();
  },

  onStartDateChange(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({ startDate: value, selectedYear: '' });
    if (!this.data.endDate || value <= this.data.endDate) {
      this.loadTimeline();
    }
  },

  onEndDateChange(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({ endDate: value, selectedYear: '' });
    if (!this.data.startDate || value >= this.data.startDate) {
      this.loadTimeline();
    }
  },

  onClearDateFilter() {
    this.setData({ selectedYear: '', startDate: '', endDate: '' });
    this.loadTimeline();
  },

  loadTimeline() {
    this.setData({ loading: true, error: '' });
    return memoryApi.getTimeline({
      notebook:true,
      year: this.data.selectedYear,
      startDate: this.data.startDate,
      endDate: this.data.endDate
    }).then((data) => {
      this.prepareNotebook(data);
      const years = data.availableYears.length ? data.availableYears : this.data.availableYears;
      this.setData({
        totalCount: data.totalCount,
        onThisDay: data.onThisDay,
        groups: data.groups,
        moodStats: data.moodStats,
        footprints: data.footprints,
        availableYears: years
      });
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载个人时光轴失败，请稍后重试' });
    }).finally(() => {
      this.setData({ loading: false });
    });
  },

  loadFavorites() {
    this.setData({ loading: true, error: '' });
    return memoryApi.getFavorites().then((res) => {
      this.setData({
        favorites: res.items,
        favoritesLoaded: true
      });
    }).catch((err) => {
      this.setData({ error: (err && err.message) || '加载收藏与回响失败，请稍后重试' });
    }).finally(() => {
      this.setData({ loading: false });
    });
  },

  onRetry() {
    if (this.data.activeView === 'favorites') {
      return this.loadFavorites();
    }
    return this.loadTimeline();
  },

  onOpenPost(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(memoryApi.openPost(id)).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开印记', icon: 'none' });
      }
    });
  },

  onOpenSceneryAlbum() {
    Promise.resolve(memoryApi.openSceneryAlbum()).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开校园风物集章册', icon: 'none' });
      }
    });
  }
});
