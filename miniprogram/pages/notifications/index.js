const { getServices } = require('../../app');

Page({
  data: {
    activeTab: '', 
    notifications: [],
    tabs: [
      { label: '全部', value: '' },
      { label: '互动', value: 'INTERACTION' },
    { label: '评论', value: 'COMMENT' },
      { label: '社交', value: 'RELATION' },
      { label: '系统', value: 'SYSTEM' },
      { label: '胶囊', value: 'CAPSULE' } // 修改了这里
    ]
  },

  notificationRequestId: 0,

  onShow() { this.loadNotifications(); },

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.val });
    return this.loadNotifications();
  },

  loadMore(){return this.loadNotifications(true);},
  retry(){return this.loadNotifications(!!this.data.notifications.length);},
  async loadNotifications(append=false) {
    if (append && (this.data.loading || !this.data.more)) return;
    const {http}=getServices();
    const requestId=++this.notificationRequestId;
    const page=append?this.pageNo+1:1;
    const category=this.data.activeTab;
    this.setData({loading:true,error:'',...(!append?{notifications:[],more:false}:{})});
    try {
      const path='/notifications?page='+page+'&pageSize=20'+(category?'&category='+category:'');
      const res=await http.request({path,method:'GET'});
      if(requestId!==this.notificationRequestId)return;
      let notifications=res.items||[];
      if(append){
        const rows=new Map(this.data.notifications.map(n=>[n.id,n]));
        for(const n of notifications)rows.set(n.id,n);
        notifications=Array.from(rows.values());
      }
      this.pageNo=page;
      this.setData({notifications,more:page*20<res.total});
    } catch(e) {
      if(requestId===this.notificationRequestId)this.setData({error:e.message||'获取通知失败'});
    } finally {
      if(requestId===this.notificationRequestId)this.setData({loading:false});
    }
  },

  async markAllRead() {
    if(this.data.marking)return;
    this.setData({marking:true});
    try {
      await getServices().unread.markAllNotificationsRead();
      await this.loadNotifications();
      wx.showToast({title:'已全部标为已读',icon:'success'});
    } catch(e) {wx.showToast({title:e.message||'操作失败',icon:'none'});}
    finally {this.setData({marking:false});}
  },

  // 新增：点击通知跳转
  onTapNotification(e) {
    const item = e.currentTarget.dataset.item;
    // 如果后端返回了 targetType 和 targetId，就可以跳转
    const { unread } = getServices();
    if (item && !item.isRead && unread && unread.markNotificationRead) {
      unread.markNotificationRead(item.id).then(()=>{
        this.setData({notifications:this.data.notifications.map(n=>n.id===item.id?{...n,isRead:true}:n)});
      }).catch(()=>wx.showToast({title:'已读状态未同步，请重试',icon:'none'}));
    }
    if (!item || !item.targetType || !item.targetId) return;

    const { router } = getServices();
    
    if (item.targetType === 'SCENERY_SPOT') return router.openScenerySpot(item.targetId);
    if (item.targetType === 'POST') {
      router.openDetail(item.targetId);
    } else if (item.targetType === 'USER') {
      router.openUserProfile(item.targetId);
    } else if (item.targetType === 'CAPSULE') {
      // 如果有胶囊详情页，可以在这里跳转，目前先跳到胶囊列表
      router.openCapsules(); 
    } else if (item.targetType === 'FRIEND_REQUEST') {
      // 后端对 FRIEND_ACCEPTED 也沿用 FRIEND_REQUEST 作为 targetType，按 type 区分入口。
      const tab = item.type === 'FRIEND_ACCEPTED' ? 'friends' : 'requests';
      wx.navigateTo({ url: `/pages/friends/index?tab=${tab}` });
    }
  }
});
