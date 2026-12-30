const { getServices } = require('../../app');

Page({
  data: {
    posts:[],photos:[],wall:false,postsBusy:false,hasMore:false,postsError:'',
    userId: '', self:false, pending:'', applying:false,
    profile: null,
    loading: true,
    error: ''
  },

  onLoad(options) {
    if (!options.id) {
      return wx.navigateBack();
    }
    this.setData({ userId: options.id });
  },
  onShow() {
    if (!this.data.userId) return;
    const viewer = String((getServices().auth.getUser() || {}).id || '');
    const resume = this.returnFromPost && this.viewer === viewer && this.data.posts.length;
    this.returnFromPost = false;
    this.viewer = viewer;
    if (!resume) {
      this.loadProfile();
      this.loadPublic(false);
    }
  },

  async loadProfile() {
    const { http } = getServices();
    const version = this.profileVersion = (this.profileVersion || 0) + 1;
    this.setData({ loading: true, error: '' });
    try {
      const data = await http.request({
        path: `/users/${this.data.userId}/profile`,
        method: 'GET'
      });
      if (version !== this.profileVersion) return;
      const self=String((getServices().auth.getUser() || {}).id)===this.data.userId;
      const pending=self||data.friend?'none':await http.request({path:'/users/'+this.data.userId+'/pending-request',method:'GET'}).catch(()=>'unknown');
      if (version !== this.profileVersion) return;
      this.setData({ profile: data, self, pending, loading: false });
    } catch (err) {
      if (version !== this.profileVersion) return;
      this.setData({ error: err.message || '加载失败', loading: false });
    }
  },

  async loadPublic(more){
    const append=more===true;
    this.retryAppend=append;
    if(append && this.data.postsBusy)return;
    const serial=this.postVersion=(this.postVersion||0)+1;
    const page=append?this.postPage+1:1;
    this.setData({postsBusy:true,postsError:''});
    try{
      const res=await getServices().http.request({path:'/posts?publicOnly=true&authorId='+encodeURIComponent(this.data.userId)+'&pageSize=12&page=' + page + (append && this.maxPostId ? '&maxPostId='+this.maxPostId : ''),method:'GET'});
      if(serial!==this.postVersion)return;
      const posts=append?this.data.posts.slice():[];
      const photos=append?this.data.photos.slice():[];
      const seen = new Set(posts.map(post=>String(post.id)));
      if (!append) this.maxPostId = '';
      for(const post of res.items){
        if (seen.has(String(post.id))) continue;
        seen.add(String(post.id));
        if(post.visibility!=='PUBLIC'||String(post.author.id)!==this.data.userId)continue;
        const id = String(post.id);
        if (!append && /^\d+$/.test(id) && (id.length > this.maxPostId.length ||
            (id.length === this.maxPostId.length && id > this.maxPostId))) this.maxPostId = id;
        const images=(post.media||[]).filter(m=>m.type==='IMAGE').map(m=>m.url);
        if(!images.length&&post.imageUrl)images.push(post.imageUrl);
        posts.push({id:post.id,title:post.title,summary:(post.content||'').slice(0,80),date:post.createdAt,cover:images[0]||''});
        images.forEach((url,i)=>photos.push({id:post.id,key:post.id+'-'+i,url}));
      }
      this.postPage=page;
      this.setData({posts,photos,hasMore:!!res.hasMore||page*12<res.total});
    }catch(e){if(serial===this.postVersion)this.setData({postsError:e.message||'暂时无法读取印记'});}
    finally{if(serial===this.postVersion)this.setData({postsBusy:false});}
  },
  retryPosts(){return this.loadPublic(this.retryAppend);},
  morePosts(){this.loadPublic(true);},
  openPost(e){this.returnFromPost=true;getServices().router.openDetail(String(e.currentTarget.dataset.id));},
  switchWall(e){this.setData({wall:e.currentTarget.dataset.mode==='photos'});},
  async addFriend(){
    if(this.data.pending==='unknown')return this.loadProfile();
    if(this.data.applying||this.data.self||this.data.profile.friend)return;
    if(this.data.pending==='incoming')return wx.navigateTo({url:'/pages/friends/index?tab=requests'});
    if(this.data.pending==='outgoing')return;
    this.setData({applying:true});
    try{
      await getServices().http.request({path:'/friends/requests',method:'POST',data:{receiverId:String(this.data.userId)}});
      this.setData({pending:'outgoing'});
      wx.showToast({title:'申请已发送',icon:'success'});
    }catch(err){wx.showToast({title:err.message||'申请失败',icon:'none'});}
    finally{this.setData({applying:false});}
  },
  previewAvatar(){
    const url=this.data.profile.avatarUrl;
    if(url)require('../../services/cloud-images').preview({current:url,urls:[url]});
    else wx.showToast({title:'暂无自定义头像',icon:'none'});
  },
  async toggleFollow() {
    const { http } = getServices();
    const { profile, userId } = this.data;
    if (this.data.followBusy || this.data.loading) return;
    this.setData({followBusy:true});
    const isFollowing = profile.following;
    try {
      await http.request({
        path: `/users/${userId}/follow`,
        method: isFollowing ? 'DELETE' : 'POST'
      });
      await this.loadProfile();
      wx.showToast({ title: isFollowing ? '已取消关注' : '已关注', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    } finally { this.setData({followBusy:false}); }
  },

  openTimeline() {
    return getServices().router.openDualTimeline(this.data.userId, !!this.data.profile.friend);
  },

  async startChat() {
    const { http, router } = getServices();
    const { userId } = this.data;
    if(this.data.chatBusy)return;
    this.setData({chatBusy:true});
    wx.showLoading({ title: '创建会话...' });
    try {
      const res = await http.request({
        path: '/chats/conversations',
        method: 'POST',
        data: { type: 'DIRECT', userId: userId }
      });
      if (!(await router.openChatRoom(res.id))) throw new Error('无法打开会话');
    } catch (err) {
      wx.showToast({ title: err.message || '无法发起聊天，必须是好友', icon: 'none' });
    } finally {
      this.setData({chatBusy:false});
      wx.hideLoading();
    }
  }
});
