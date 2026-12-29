// 账号与好友关系页（郑凯柔 · 第二周「账号/关系」模块）。
// 四页签：好友 / 申请 / 关注 / 粉丝；支持通过审批、解除好友、关注与取关、发起私聊。

const { getServices } = require('../../app');

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
}

Page({
  data: {
    activeTab: 'friends', keyword:'', results:[], searched:false, searching:false, searchError:'', more:false,
    friendsList: [],
    requestsList: [],
    followingList: [],
    followersList: [],
    busy:{}, loading: false,
    error: ''
  },

  onLoad(options) {
    if(options && options.q){
      try {this.initialQuery=decodeURIComponent(options.q).slice(0,64);}
      catch(_){this.initialQuery=String(options.q).slice(0,64);}
    }
    const tab = (options && options.tab) || '';
    if (['friends', 'requests', 'following', 'followers'].includes(tab)) {
      this.setData({ activeTab: tab });
    }
  },

  onShow() {
    const account = String((getServices().auth.getUser() || {}).id || '');
    if (this.account !== account) {
      this.account = account;
      this.setData({searched:false});
      this.clearSearch();
      this.setData({friendsList:[], requestsList:[], followingList:[], followersList:[], hasNext:false});
    }
    if(this.initialQuery){
      this.setData({keyword:this.initialQuery});
      this.initialQuery='';
      return this.searchPeople();
    }
    const visited = this.visited;
    this.visited = null;
    if (!this.data.searched) this.loadData();
    else if (visited && visited.account === account) this.refreshPerson(visited.id);
  },

  async refreshPerson(id) {
    const version = this.searchVersion;
    try {
      const person = await getServices().http.request({path:'/users/'+id+'/profile',method:'GET'});
      if (version !== this.searchVersion || typeof person.friend !== 'boolean') return;
      this.setData({results:this.data.results.map(row=>String(row.id)===id
        ? {...row,friend:person.friend,nickname:person.nickname || row.nickname,
           avatarUrl:person.avatarUrl === undefined ? row.avatarUrl : person.avatarUrl}
        : row)});
    } catch (_) {
      if (version === this.searchVersion) this.setData({searchError:'好友状态未更新，请重新搜索'});
    }
  },

  changeKeyword(e) {
    if (this.data.searched && !e.detail.value) this.loadData();
    this.searchVersion=(this.searchVersion||0)+1;
    this.setData({keyword:e.detail.value,results:[],searched:false,searching:false,more:false,searchError:''});
  },
  clearSearch(){this.changeKeyword({detail:{value:''}});},
  async searchPeople(e) {
    const keyword=this.data.keyword.trim();
    if(!keyword || this.data.searching)return;
    const append=!!(e && e.currentTarget && e.currentTarget.dataset.more);
    const page=append?this.searchPage+1:1;
    const version=this.searchVersion=(this.searchVersion||0)+1;
    this.setData({searching:true,searchError:'',searched:true});
    try {
      const res=await getServices().http.request({path:'/users/search?keyword='+encodeURIComponent(keyword)+'&page='+page,method:'GET'});
      if(version!==this.searchVersion)return;
      this.searchPage=page;
      this.setData({results:mergeRows(append?this.data.results:[],res.items),more:res.hasMore});
    } catch(err){if(version===this.searchVersion)this.setData({searchError:err.message||'搜索失败，请重试'});}
    finally{if(version===this.searchVersion)this.setData({searching:false});}
  },
  switchTab(e) {
    this.setData({searched:false});
    this.clearSearch();
    this.setData({ activeTab: e.currentTarget.dataset.tab }, () => {
      this.loadData();
    });
  },

  loadMore(){return this.loadData(true);},
  async loadData(append=false) {
    const tab=this.data.activeTab;
    if(append && (!this.data.hasNext || this.data.loadingMore))return;
    const version=this.listVersion=(this.listVersion||0)+1;
    const {http,auth}=getServices();
    const myId=String((auth.getUser()||{}).id||'');
    const page=append?this.listPage+1:1;
    const paths={friends:'/friends?',requests:'/friends/requests?direction=incoming&status=PENDING&',
      following:'/users/'+myId+'/following?',followers:'/users/'+myId+'/followers?'};
    this.setData({loading:!append,loadingMore:append,error:''});
    try {
      const res=await http.request({path:paths[tab]+'page='+page+'&pageSize=50',method:'GET'});
      if(version!==this.listVersion)return;
      const items = normalizeList(res);
      let legacy;
      if (tab==='followers' && items.some(item=>typeof item.followed !== 'boolean')) {
        if (!append || !this.legacyFollowing) {
          const ids = new Set();
          for (let n=1; ; n++) {
            const data = await http.request({path:'/users/'+myId+'/following?page='+n+'&pageSize=50',method:'GET'});
            if (version!==this.listVersion) return;
            const batch = normalizeList(data);
            const before = ids.size;
            batch.forEach(item=>ids.add(toUser(item).id));
            if (n*50>=data.total || (!data.hasMore && batch.length<50)) break;
            if (ids.size===before) throw Error('关注列表加载异常，请重试');
          }
          this.legacyFollowing = ids;
        }
        legacy = this.legacyFollowing;
      }
      const rows=items.map(item=>{
        if(tab==='requests')return {...item,senderName:item.senderName||'用户 '+item.senderId};
        const person=toUser(item);
        person.followed=tab==='following'||(typeof item.followed==='boolean'?item.followed:!!legacy && legacy.has(person.id));
        return person;
      });
      const key=tab+'List';
      const list=mergeRows(append?this.data[key]:[],rows);
      this.listPage=page;
      this.setData({[key]:list,hasNext:rows.length>0 && (res.hasMore||page*50<res.total||false)});
    } catch(err) {
      if(version!==this.listVersion)return;
      if(append)wx.showToast({title:'加载失败，请重试',icon:'none'});
      else this.setData({error:err.message||'加载失败'});
    } finally {
      if(version===this.listVersion)this.setData({loading:false,loadingMore:false});
    }
  },

  lockRow(e) {
    const id = e.currentTarget.dataset.id;
    const key = this.data.activeTab + '_' + id;
    if (!id || this.data.busy[key]) return;
    this.setData({busy:{...this.data.busy, [key]:true}});
    return key;
  },
  unlockRow(key) {
    const busy = {...this.data.busy};
    delete busy[key];
    this.setData({busy});
  },

  async handleRequest(e) {
    const key = this.lockRow(e);
    if (!key) return;
    try {
      const { id, action } = e.currentTarget.dataset;
      const { http } = getServices();
      try {
        await http.request({ path: `/friends/requests/${id}`, method: 'PATCH', data: { action } });
        wx.showToast({ title: action === 'ACCEPT' ? '已通过' : '已拒绝', icon: 'success' });
        await this.loadData();
      } catch (err) {
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      }
    } finally {
      this.unlockRow(key);
    }
  },

  async removeFriend(e) {
    const key = this.lockRow(e);
    if (!key) return;
    try {
      const { id } = e.currentTarget.dataset;
      if (!id) return;
      const { http } = getServices();
      const confirmed = await confirmModal('解除好友', '确定解除与 TA 的好友关系吗？');
      if (!confirmed) return;
      try {
        await http.request({ path: `/friends/${id}`, method: 'DELETE' });
        wx.showToast({ title: '已解除好友', icon: 'none' });
        await this.loadData();
      } catch (err) {
        wx.showToast({ title: (err && err.message) || '解除失败', icon: 'none' });
      }
    } finally {
      this.unlockRow(key);
    }
  },

  async toggleFollow(e) {
    const key = this.lockRow(e);
    if (!key) return;
    try {
      const { id, followed, source } = e.currentTarget.dataset;
      if (!id) return;
      const isFollowed = followed === true || followed === 'true';
      // 粉絲頁的「已关注」只是狀態標示；取關只允許在「关注」頁進行。
      if (source === 'followers' && isFollowed) return;
      const { http } = getServices();
      try {
        await http.request({ path: `/users/${id}/follow`, method: isFollowed ? 'DELETE' : 'POST' });
        wx.showToast({ title: isFollowed ? '已取消关注' : '已关注', icon: 'none' });
        await this.loadData();
      } catch (err) {
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      }
    } finally {
      this.unlockRow(key);
    }
  },

  async startChat(e) {
    const key = this.lockRow(e);
    if (!key) return;
    try {
      const { id } = e.currentTarget.dataset;
      if (!id) return;
      const { http, router } = getServices();
      wx.showLoading({ title: '创建会话...' });
      try {
        const res = await http.request({
          path: '/chats/conversations',
          method: 'POST',
          data: { type: 'DIRECT', userId: String(id) }
        });
        const conversationId = String((res && (res.id || res.conversationId)) || '');
        if (!conversationId) throw new Error('无法打开会话');
        wx.hideLoading();
        router.openChatRoom(conversationId, { type: 'DIRECT', peerName: (e.currentTarget.dataset.nickname || '') });
      } catch (err) {
        wx.hideLoading();
        wx.showToast({ title: (err && err.message) || '无法发起聊天，必须是好友', icon: 'none' });
      }
    } finally {
      this.unlockRow(key);
    }
  },

  goUserProfile(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    if (this.data.searched) this.visited = {id:String(id),account:this.account};
    wx.navigateTo({ url: `/pages/user-profile/index?id=${id}` });
  },

  goNotifications() {
    wx.navigateTo({ url: '/pages/notifications/index' });
  }
});

function mergeRows(previous, incoming) {
  const rows = new Map();
  for (const item of previous.concat(incoming)) rows.set(String(item.id), item);
  return Array.from(rows.values());
}

function toUser(item) {
  return {
    id: String(item.id || item.userId || ''),
    nickname: String(item.nickname || '校园同学'),
    avatarUrl: String(item.avatarUrl || '')
  };
}

function confirmModal(title, content) {
  if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return Promise.resolve(false);
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      success: (res) => resolve(Boolean(res.confirm)),
      fail: () => resolve(false)
    });
  });
}
