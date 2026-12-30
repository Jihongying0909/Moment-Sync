const memoryApi = require('../../services/client');

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    trailCampus:"YUEHAI",trailPins:[],trailRows:[],trailId:"",trailUrl:"",trailError:"",
    activeView: 'archive',
    notebook:null, calendar:[], dayPosts:[], picked:'', month:'', badges:[],
    cinema:false,cut:false,music:false,filmYear:"",filmYears:[],skipped:0,film:[], frame:0, playing:false, speeds:['3 秒','4.5 秒','7 秒'], speed:1,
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
    this.requestYear=options && options.year || "";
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
    this.stopSound();
    this.setData({ cinema:false,activeView: key, error: '',playing:false });
    if(['calendar','badges','film'].includes(key)&&(this.data.selectedYear||this.data.startDate||this.data.endDate))this.onClearDateFilter();
    if(key==='footprint')this.loadTrail()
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
    const film=posts.filter(p=>p.imageUrl).sort((a,b)=>String(a.displayDate).localeCompare(String(b.displayDate))).map(({id,title,imageUrl,displayDate,campusLocation})=>({id,title,imageUrl,displayDate,campusLocation}));
    const badges=[['初次落笔',posts.length,1],['三日晴',stats&&stats.longest,3],['光影收藏家',film.length,10],['校园漫游家',stats&&stats.places,10],['回声信箱',stats&&stats.comments,20],['四季手账',stats&&stats.months,12]]
      .filter(r=>r[1]!=null).map(([name,n,goal])=>({name,n,goal,earned:n>=goal,progress:Math.min(100,100*n/goal)}));
    this.stopSound()
    if(this.selectComponent){
      const pal=this.selectComponent('#xiaoshi')
      if(pal&&pal.grow)pal.grow(stats)
      if(pal&&pal.remind&&this.data.activeView!=='film'&&data.onThisDay&&data.onThisDay.length)pal.remind('去年今天，你留下了 '+data.onThisDay.length+' 条印记。')
    }
    this.fullFilm=film
    const years=[...new Set(film.map(p=>String(p.displayDate||'').slice(0,4)).filter(Boolean))].sort().reverse()
    this.setData({notebook:stats||null,badges,filmYears:['全部年份',...years]})
    this.filterFilm(this.requestYear||this.data.filmYear)
    this.requestYear=''
    this.trailPosts=posts.filter(p=>p.scenerySpotId)
    if(this.data.activeView==='footprint')this.loadTrail()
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
      this.filmChange({detail:{current:(this.data.frame + step + count) % count}});
    }
  },
  toggleFilm(){if(this.data.film.length<2)return;if(this.data.playing)this.stopSound();this.setData({playing:!this.data.playing});},
  filmChange(e){
    const frame=e.detail.current,p=this.data.film[frame]
    if(!p)return
    this.setData({frame})
    try{wx.setStorageSync('reel:'+this.data.filmYear,String(p.id))}catch(err){}
  },
  speedChange(e){this.setData({speed:Number(e.detail.value)});},
  onHide(){this.stopSound();this.setData({playing:false})},
  onUnload(){this.seq=(this.seq||0)+1;this.stopSound();this.trailVersion=(this.trailVersion||0)+1},
  filterFilm(year){
    const film=this.fullFilm.filter(p=>!year||p.displayDate.startsWith(year))
    this.stopSound()
    let id
    try{id=wx.getStorageSync('reel:'+year)}catch(e){}
    this.setData({cinema:false,film,filmYear:year,skipped:0,playing:false,frame:Math.max(0,film.findIndex(p=>String(p.id)===id))})
  },
  expandFilm(){this.setData({cinema:!this.data.cinema})},
  switchCut(){this.setData({cut:!this.data.cut})},
  chooseYear(e){this.filterFilm(+e.detail.value?this.data.filmYears[e.detail.value]:'')},
  retryFilm(){this.filterFilm(this.data.filmYear)},
  skipPhoto(e){
    const id=e.currentTarget.dataset.id
    const film=this.data.film.filter(p=>String(p.id)!==String(id))
    if(film.length===this.data.film.length)return
    const current=this.data.film[this.data.frame]
    const index=film.indexOf(current)
    this.setData({cinema:this.data.cinema&&film.length>0,film,frame:index<0?Math.min(this.data.frame,Math.max(0,film.length-1)):index,
      skipped:this.data.skipped+1,playing:film.length>1&&this.data.playing})
    if(film.length<2)this.stopSound()
  },
  stopSound(){
    if(this.audio){const player=this.audio;this.audio=null;player.destroy()}
    if(this.data.music)this.setData({music:false})
  },
  localSong(){
    wx.chooseMessageFile({count:1,type:'file',extension:['mp3','m4a','wav'],
      success:r=>{if(r.tempFiles.length)this.startSound(r.tempFiles[0].path)}})
  },
  toggleSound(){if(this.audio)this.stopSound();else this.startSound('/modules/memory/afternoon.mp3')},
  startSound(src){
    this.stopSound()
    const player=this.audio=wx.createInnerAudioContext()
    player.loop=true;player.volume=.24
    player.onPlay(()=>{if(player===this.audio)this.setData({music:true})})
    player.onError(()=>{if(player===this.audio){this.stopSound();wx.showToast({title:'请尝试选择本地音乐',icon:'none'})}})
    player.src=src;player.play()
  },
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
    const seq=this.seq=(this.seq||0)+1
    this.setData({loading:true,error:''})
    return memoryApi.getTimeline({
      notebook:true,
      year: this.data.selectedYear,
      startDate: this.data.startDate,
      endDate: this.data.endDate
    }).then((data) => {
      if(seq!==this.seq)return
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
      if(seq!==this.seq)return
      this.setData({ error: (err && err.message) || '加载个人时光轴失败，请稍后重试' });
    }).finally(() => {
      if(seq!==this.seq)return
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

  poster(){
    const fail=()=>wx.showToast({title:'海报生成失败',icon:'none'})
    this.createSelectorQuery().select('#trailPoster').node().exec(result=>{
      const canvas=result[0]&&result[0].node
      if(!canvas)return fail()
      canvas.width=720;canvas.height=1000
      require('../../services/trail-poster').drawTrail(canvas.getContext('2d'),this.data.trailCampus,this.data.trailPins)
      wx.canvasToTempFilePath({canvas,success:r=>wx.previewImage({urls:[r.tempFilePath]}),fail})
    })
  },
  async loadTrail(event){
    const campus=event&&event.currentTarget.dataset.campus||this.data.trailCampus
    const token=this.trailVersion=(this.trailVersion||0)+1
    this.setData({trailCampus:campus,trailRows:[],trailPins:[],trailError:'',trailUrl:'',trailId:''})
    try{
      const {scenery}=require('../../../../app').getServices()
      const trailUrl=scenery.getMapUrl(campus)
      if(trailUrl.startsWith('/modules/scenery/')&&typeof wx!=='undefined'&&wx.loadSubpackage){
        await new Promise((resolve,reject)=>wx.loadSubpackage({name:'scenery',success:resolve,fail:reject}))
      }
      const res=await scenery.listSpots({campus})
      if(token!==this.trailVersion)return
      const pins=res.items.filter(s=>s.campus===campus).map(s=>({
        id:String(s.id),name:s.name,mapX:s.mapX,mapY:s.mapY,x:s.mapX,y:s.mapY,
        count:(this.trailPosts||[]).filter(p=>String(p.scenerySpotId)===String(s.id)).length
      }))
      const first=new Map()
      ;(this.trailPosts||[]).forEach(p=>first.set(String(p.scenerySpotId),p.displayDate))
      pins.sort((a,b)=>(first.get(a.id)||'z').localeCompare(first.get(b.id)||'z'))
      const visited=pins.filter(p=>p.count)
      this.setData({trailPins:pins,trailUrl,visited:visited.length})
      if(visited.length)this.selectTrail(visited[0].id)
    }catch(e){if(token===this.trailVersion)this.setData({trailError:'地图暂时未加载，点击重试'})}
  },
  selectTrail(input){
    const id=typeof input==='string'?input:input.currentTarget.dataset.id
    const pin=this.data.trailPins.find(p=>p.id===String(id))
    if(pin)this.setData({trailId:pin.id,trailTitle:pin.name,trailRows:(this.trailPosts||[]).filter(p=>String(p.scenerySpotId)===pin.id)})
  },
  onOpenSceneryAlbum() {
    Promise.resolve(memoryApi.openSceneryAlbum()).catch((err) => {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: (err && err.message) || '无法打开校园风物集章册', icon: 'none' });
      }
    });
  }
});
