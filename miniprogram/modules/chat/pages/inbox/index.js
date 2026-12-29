// 消息中心 Tab 宿主入口（郑凯柔 · 第二周「消息」模块）。
// 1. 聊天会话列表：点击进入聊天室，右上角可发起群聊或进入好友申请；
// 2. 站内通知：四类分类切换（互动 / 社交 / 系统 / 胶囊）与点击跳转；
// 3. 复用公共 ws 实时状态、权威未读同步与一键已读，保持与既有公共层一致。

const { getServices } = require('../../../../app');

const WS_LABELS = {
  connected: '实时在线',
  connecting: '连接中…',
  authenticating: '认证中…',
  reconnecting: '断线重连中…',
  polling: '轮询同步中',
  idle: '待连接',
  closed: '未连接'
};

const NOTIFICATION_TITLES = {
  FOLLOW: '新的关注',
  FRIEND_REQUEST: '好友申请',
  FRIEND_ACCEPTED: '已成为好友',
  COMMENT: '新评论',
  REPLY: '新回复',
  RATING: '收到评分',
  RESONATE: '同频共鸣',
  WARM: '暖心回响',
  FUNNY: '好笑回响',
  CHEER: '加油回响',
  FAVORITE: '收到收藏',
  REACTION: '时光回响',
  REPORT_RESOLVED: '举报处理结果',
  CAPSULE_UNLOCKED: '时光胶囊已解封'
};

const NOTIFICATION_CATEGORIES = [
  { label: '全部', value: '' },
  { label: '互动', value: 'INTERACTION' },
    { label: '评论', value: 'COMMENT' },
  { label: '社交', value: 'RELATION' },
  { label: '系统', value: 'SYSTEM' },
  { label: '胶囊', value: 'CAPSULE' }
];

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

function formatConversationTitle(item) {
  if (!item || typeof item !== 'object') return '校园会话';
  if (item.type === 'DIRECT' && item.peer && item.peer.nickname) {
    return String(item.peer.nickname);
  }
  return String(item.name || item.title || (item.peer && item.peer.nickname) || item.peerNickname || '校园会话');
}

// 明信片 content 是 JSON 字符串，只取展示摘要需要的点位名称。
function parsePostcardSpotName(content) {
  if (content && typeof content === 'object' && !Array.isArray(content)) {
    return String(content.spotName || '深大风物');
  }
  const text = String(content === undefined || content === null ? '' : content).trim();
  if (!text) return '深大风物';
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? String(parsed.spotName || '深大风物')
      : '深大风物';
  } catch (_) {
    return '深大风物';
  }
}

function formatLastMessage(item) {
  if (!item || typeof item !== 'object') return '暂无新消息';
  if (typeof item.lastMessagePreview === 'string' && item.lastMessagePreview.trim()) {
    return item.lastMessagePreview;
  }
  const msg = item.lastMessage;
  if (!msg) return '暂无新消息';
  if (typeof msg === 'string') return msg;
  if (typeof msg === 'object') {
    const msgType = String(msg.messageType || msg.message_type || 'TEXT').toUpperCase();
    if (msgType === 'IMAGE') return '[图片]';
    if (msgType === 'POSTCARD') {
      return `[明信片] 「${parsePostcardSpotName(msg.content)}」校园实拍明信片`;
    }
    if (msgType === 'POST_CARD') {
      return msg.cardAvailable && msg.postCard && msg.postCard.title
        ? `[印记] ${msg.postCard.title}`
        : (msg.content || '[印记卡片]');
    }
    return String(msg.content || '暂无新消息');
  }
  return '暂无新消息';
}

function formatNotificationTitle(item) {
  if (!item || typeof item !== 'object') return '站内通知';
  if (item.title) return String(item.title);
  const type = String(item.type || '').toUpperCase();
  return NOTIFICATION_TITLES[type] || type || '站内通知';
}

Page({
  onPageScroll(){
    const pal=this.selectComponent('#xiaoshi');
    if(pal)pal.scrolling();
  },
  data: {
    activeTab: 'conversations',
    notificationCategory: '',
    notificationCategories: NOTIFICATION_CATEGORIES,
    authenticated: false,
    wsState: 'idle',
    wsLabel: '待连接',
    chatUnread: 0,
    notificationUnread: 0,
    conversations: [], visibleRooms: [], roomQuery:'', roomMode:'all',
    filters:[{key:'all',label:'全部'},{key:'unread',label:'未读'},{key:'GROUP',label:'群聊'},{key:'DIRECT',label:'私聊'}],
    notifications: [],
    loading: false,
    error: ''
  },

  onLoad() {
    this._visible = false;
    const { ws, unread } = getServices();
    this._unsubWs = ws ? ws.onStatus((status) => {
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
    }) : null;
    this._unsubWsMsg = ws ? ws.onMessage((frame) => {
      if (!this._visible || !this.data.authenticated || this.data.loading) return;
      const type = String((frame && frame.type) || '').toUpperCase();
      if (type === 'MESSAGE' || type === 'CONVERSATIONS_CHANGED') {
        if (this.data.activeTab === 'conversations') {
          this.loadActiveList();
        }
      } else if (type === 'NOTIFICATION_UNREAD_COUNT') {
        if (this.data.activeTab === 'notifications') {
          this.loadActiveList(true);
        }
      } else if (type === 'AUTH_OK') {
        this.loadAll();
      }
    }) : null;
    // 轮询时角标和会话摘要各有数据源。只刷新用户正在查看的列表。
    this._unsubPoll = ws && typeof ws.onPoll === 'function' ? ws.onPoll(() => {
      if (this._visible && this.data.authenticated && !this.data.loading && !this._pollingList) {
        return this.loadActiveList(true);
      }
    }) : null;
    this._unsubUnread = unread ? unread.subscribe((snapshot) => {
      this.setData({
        chatUnread: snapshot.chatUnread,
        notificationUnread: snapshot.notificationUnread
      });
    }) : null;
  },

  onHide() {
    this._groupVersion=(this._groupVersion||0)+1;
    this._visible = false;
  },

  onUnload() {
    this._groupVersion=(this._groupVersion||0)+1;
    this._visible = false;
    if (this._unsubWs) this._unsubWs();
    if (this._unsubWsMsg) this._unsubWsMsg();
    if (this._unsubUnread) this._unsubUnread();
    if (this._unsubPoll) this._unsubPoll();
    this._listRequest = null;
  },

  onShow() {
    this._visible = true;
    const { auth, ws, unread } = getServices();
    const authenticated = auth.isAuthenticated();
    const account=authenticated && auth.getUser && (auth.getUser()||{}).id;
    if(this.account!==account){
      this.account=account;
      this.setData({conversations:[],visibleRooms:[],roomQuery:'',roomMode:'all',notifications:[]});
    }
    this.setData({ authenticated });
    if (ws) {
      const status = ws.getStatus();
      this.setData({
        wsState: status.state,
        wsLabel: WS_LABELS[status.state] || status.state
      });
      if (authenticated && status.state !== 'connected' && status.state !== 'connecting' && status.state !== 'authenticating') {
        ws.connect();
      }
    }
    if (unread) {
      const snapshot = unread.getState();
      this.setData({
        chatUnread: snapshot.chatUnread,
        notificationUnread: snapshot.notificationUnread
      });
      unread.syncTabBarBadge();
    }
    if (authenticated) {
      this.loadAll();
    } else {
      this.setData({ conversations: [], notifications: [], error: '' });
    }
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadAll()).finally(() => {
      if (typeof wx !== 'undefined' && wx.stopPullDownRefresh) {
        wx.stopPullDownRefresh();
      }
    });
  },

  onSwitchTab(event) {
    const tab = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    this.setData({ activeTab: tab, error: '' });
    if (this.data.authenticated) {
      this.loadAll();
    }
  },

  onSwitchNotificationCategory(event) {
    const value = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.value;
    const next = value === undefined || value === null ? '' : String(value);
    if (next === this.data.notificationCategory) return;
    this.setData({ notificationCategory: next, error: '' });
    if (this.data.authenticated) {
      this.loadActiveList();
    }
  },

  loadMoreNotifications() {
    if(this.data.loading || this.data.loadingMore || !this.data.moreNotifications)return;
    return this.loadActiveList(false,true);
  },
  loadActiveList(background = false, append = false) {
    if(background && this.data.loadingMore)return;
    const page = append ? this.notificationPage+1 : 1;
    const { auth, http } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();

    const request = {};
    this._listRequest = request;
    if (background) this._pollingList = true;
    else this.setData({ loading: !append, loadingMore:append, error: '' });
    const reqPath = this.data.activeTab === 'notifications'
      ? (this.data.notificationCategory
        ? `/notifications?page=${page}&pageSize=20&category=${this.data.notificationCategory}`
        : `/notifications?page=${page}&pageSize=20`)
      : '/chats/conversations';

    return http.request({ path: reqPath, method: 'GET', authRequired: true })
      .then(async (res) => {
        if(reqPath==='/chats/conversations' && res && res.total){
          const rows=normalizeList(res).slice();
          for(let page=2;rows.length && rows.length<res.total && request===this._listRequest;page++){
            const batch=normalizeList(await http.request({path:reqPath+'?page='+page+'&pageSize=20',method:'GET',authRequired:true}));
            if(!batch.length)break;
            rows.push(...batch);
          }
          res=Array.from(new Map(rows.map(r=>[String(r.id),r])).values());
        }
        if (request !== this._listRequest || (background && !this._visible)) return;
        if (background && this.data.error) this.setData({ error: '' });
        const list = normalizeList(res);
        if (this.data.activeTab === 'notifications') {
          const incoming = list.map((item) => ({
              id: String(item.id || ''),
              title: formatNotificationTitle(item),
              content: String(item.content || ''),
              createdAt: String(item.createdAt || item.created_at || ''),
              isRead: Boolean(item.isRead ?? item.is_read),
              type: String(item.type || ''),
              targetType: String(item.targetType || item.target_type || ''),
              targetId: String(item.targetId || item.target_id || '')
            }));
          const preserve = background && this.notificationPage>1;
          const merged = new Map();
          const rows=append ? this.data.notifications.concat(incoming)
            : preserve ? incoming.concat(this.data.notifications) : incoming;
          for(const row of rows)if(!merged.has(row.id))merged.set(row.id,row);
          if(!preserve)this.notificationPage=page;
          this.setData({notifications:Array.from(merged.values()),moreNotifications:this.notificationPage*20<res.total});
        } else {
          this.setData({
            conversations: list.map((item) => ({
              id: String(item.id || item.conversationId || ''),
              title: formatConversationTitle(item),
              type: String(item.type || 'DIRECT'),
              name: String(item.name || ''),
              ownerId: String(item.ownerId || ''),
              peerName: item.peer && item.peer.nickname ? String(item.peer.nickname) : '',
              faces: item.type==='GROUP' && this._groupCache && this._groupCache.get(String(item.id))?.faces || [],
              peerAvatar: item.peer && item.peer.avatarUrl ? String(item.peer.avatarUrl) : '',
              lastMessage: formatLastMessage(item),
              initial:formatConversationTitle(item).slice(0,1),
              time:String(item.lastMessageAt||'').slice(5,16),
              unreadCount: Number(item.unreadCount ?? item.unread_count ?? 0)
            }))
          });
          this.filterRooms();
          this.loadGroupFaces(http);
        }
      })
      .catch((err) => {
        if (request === this._listRequest && append) {
          wx.showToast({title:"加载失败，请重试",icon:"none"});
        } else if (request === this._listRequest && !background) {
          this.setData({ error: (err && err.message) || '消息接口暂未就绪，请稍后重试' });
        }
      })
      .finally(() => {
        if (background) this._pollingList = false;
        else if (request === this._listRequest) this.setData({ loading: false, loadingMore:false });
      });
  },

  loadAll() {
    const { auth, unread } = getServices();
    if (!auth.isAuthenticated()) return Promise.resolve();
    return Promise.all([
      this.loadActiveList(),
      unread ? unread.refresh().catch(() => {}) : Promise.resolve()
    ]);
  },

  onMarkAllRead() {
    const { unread } = getServices();
    if (!unread || this._marking) return;
    this._marking = true;
    return unread.markAllNotificationsRead()
      .then(() => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '已全部标为已读', icon: 'none' });
        }
        this.loadAll();
      })
      .catch((err) => {
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
        }
      }).finally(()=>{this._marking=false;});
  },

  onGoLogin() {
    const { auth, router } = getServices();
    auth.saveRedirect(router.ROUTES.CHAT);
    return router.openLogin();
  },

  onTapNotification(event) {
    const item = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.item;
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
      return router.openDetail(item.targetId);
    }
    if (item.targetType === 'USER') {
      return router.openUserProfile(item.targetId);
    }
    if (item.targetType === 'CAPSULE') {
      return router.openCapsules();
    }
    if (item.targetType === 'FRIEND_REQUEST') {
      // 后端对 FRIEND_ACCEPTED 也沿用 FRIEND_REQUEST 作为 targetType，按 type 区分入口。
      const tab = item.type === 'FRIEND_ACCEPTED' ? 'friends' : 'requests';
      return wx.navigateTo({ url: `/pages/friends/index?tab=${tab}` });
    }
    return undefined;
  },

  goToChatRoom(e) {
    const ds = (e.currentTarget && e.currentTarget.dataset) || {};
    const id = ds.id;
    if (!id) return;
    const params = [`id=${id}`];
    if (ds.type) params.push(`type=${encodeURIComponent(ds.type)}`);
    if (ds.name) params.push(`name=${encodeURIComponent(ds.name)}`);
    if (ds.ownerId) params.push(`ownerId=${encodeURIComponent(ds.ownerId)}`);
    if (ds.peerName) params.push(`peerName=${encodeURIComponent(ds.peerName)}`);
    if (ds.peerAvatar) params.push(`peerAvatar=${encodeURIComponent(ds.peerAvatar)}`);
    wx.navigateTo({ url: `/modules/chat/pages/room/index?${params.join('&')}` });
  },

  goGroupCreate() {
    return getServices().router.openGroupCreate();
  },

  moreActions(){
    wx.showActionSheet({itemList:['查找同学 / 加好友','发起群聊','好友申请'],success:({tapIndex})=>{
      if(tapIndex===0)this.findPeople();
      if(tapIndex===1)this.goGroupCreate();
      if(tapIndex===2)this.goFriendRequests();
    }});
  },
  findPeople() {
    wx.navigateTo({url:'/pages/friends/index?tab=friends&q='+encodeURIComponent(this.data.roomQuery.trim())});
  },
  searchRooms(e){this.setData({roomQuery:e.detail.value});this.filterRooms();},
  pickMode(e){this.setData({roomMode:e.currentTarget.dataset.mode});this.filterRooms();},
  getPins(){
    try {const value=wx.getStorageSync('chat.pins.'+this.account);return Array.isArray(value)?value:[];}catch(_){return [];}
  },
  togglePin(e){
    if(!this.account)return;
    const id=e.currentTarget.dataset.id,pins=this.getPins();
    try{
      wx.setStorageSync('chat.pins.'+this.account,pins.includes(id)?pins.filter(x=>x!==id):pins.concat(id));
      this.filterRooms();
    }catch(_){wx.showToast({title:'置顶未保存',icon:'none'});}
  },
  storedDraft(id){
    if(!this.account)return '';
    try{const value=wx.getStorageSync('draft.'+this.account+':'+id);return typeof value==='string'?value:'';}catch(_){return '';}
  },
  async loadGroupFaces(http){
    const version=this._groupVersion=(this._groupVersion||0)+1;
    const cache=this._groupCache || (this._groupCache=new Map());
    const queue=this.data.conversations.filter(r=>r.type==='GROUP' && r.id &&
      (!cache.has(r.id)||Date.now()-cache.get(r.id).time>60000));
    const next=async()=>{
      while(queue.length && version===this._groupVersion){
        const room=queue.shift();
        try {
          const data=await http.request({path:'/chats/conversations/'+room.id+'/members',method:'GET',authRequired:true});
          if(version!==this._groupVersion)return;
          const faces=normalizeList(data.members||data).slice(0,9).map(row=>{
            const person=row.user||row;
            return {id:String(person.id||row.userId),photo:person.avatarUrl||'',initial:Array.from(person.nickname||'友')[0]};
          });
          cache.set(room.id,{faces,time:Date.now()});
          this.setData({conversations:this.data.conversations.map(r=>r.id===room.id?{...r,faces}:r)});
          this.filterRooms();
        }catch(_){/* Member lookup must not block opening a chat. */}
      }
    };
    await Promise.all([next(),next()]);
  },
  filterRooms(){
    const pins=this.getPins(),mode=this.data.roomMode,q=this.data.roomQuery.trim().toLowerCase();
    const drafts=this.account && typeof getApp==='function' && getApp().chatDrafts || {};
    const visibleRooms=this.data.conversations.filter(r=>mode==='all'||(mode==='unread'?r.unreadCount>0:r.type===mode))
      .map(r=>({...r,pinned:pins.includes(r.id),draft:drafts[this.account+':'+r.id]||this.storedDraft(r.id)}))
      .filter(r=>[r.title,r.lastMessage,r.draft].some(s=>s.toLowerCase().includes(q)))
      .sort((a,b)=>Number(b.pinned)-Number(a.pinned));
    this.setData({visibleRooms});
  },

  goFriendRequests() {
    wx.navigateTo({ url: '/pages/friends/index?tab=requests' });
  }
});
