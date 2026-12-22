const { getServices } = require('../../app');

Page({
  data: {
    nickname: '', bio: '', avatarUrl: '', avatarPreview: '', avatarUploading: false, avatarError: '',
    tagList: [], selectedTagIds: [], submitting: false, profileStatus: 'idle'
  },

  onLoad() {
    return this.loadProfile();
  },

  onUnload(){this._disposed=true;},

  async loadProfile() {
    if (this.data.profileStatus === 'loading') return;
    const { http } = getServices();
    this.setData({ profileStatus: 'loading' });
    try {
      const user = await http.request({ path: '/users/me', method: 'GET' });
      this.setData({
        nickname: user.nickname || '',
        bio: user.bio || '',
        avatarUrl: user.avatarUrl || '',
        selectedTagIds: (user.interests || []).map(t => String(t.id)),
        profileStatus: 'ready'
      });
      this.loadTags();
    } catch (err) {
      this.setData({ profileStatus: 'error' });
    }
  },

  async loadTags() {
    const { http } = getServices();
    try {
      const tags = await http.request({ path: '/tags', method: 'GET' });
      const tagList = (tags || []).map(t => ({
        id: String(t.id),
        name: t.name,
        selected: this.data.selectedTagIds.includes(String(t.id))
      }));
      this.setData({ tagList });
    } catch (err) {}
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  toggleTag(e) {
    const id = String(e.currentTarget.dataset.id);
    let selected = this.data.selectedTagIds.slice();
    if (selected.includes(id)) {
      selected = selected.filter(t => t !== id);
    } else {
      if (selected.length >= 5) return wx.showToast({ title: '最多选5个', icon: 'none' });
      selected.push(id);
    }
    const tagList = this.data.tagList.map(t => ({ ...t, selected: selected.includes(t.id) }));
    this.setData({ selectedTagIds: selected, tagList });
  },

  onChooseAvatar(event){const path=event.detail&&event.detail.avatarUrl;if(path)return this.uploadAvatar(path);},

  chooseAvatar() {
    if(this.data.avatarUploading||this.data.submitting)return;
    wx.chooseMedia({count:1,mediaType:['image'],sizeType:['compressed'],success:res=>{const file=res.tempFiles&&res.tempFiles[0];if(!file)return;if(file.size>5*1024*1024){this.setData({avatarError:'头像图片最大 5MB，请先压缩后再选'});return;}this.uploadAvatar(file.tempFilePath);},fail:err=>{if(!/cancel/i.test(err.errMsg||''))this.setData({avatarError:'无法打开相册，请检查微信相册权限'});}});
  },

  async uploadAvatar(path){
    if(this.data.avatarUploading||this.data.submitting||this.data.profileStatus!=='ready')return;
    this._avatarPath=path;
    this.setData({avatarPreview:path,avatarUploading:true,avatarError:''});
    try{
      const {http}=getServices();
      if(typeof http.uploadImage!=='function')throw new Error('公共上传服务暂不可用');
      const url=await http.uploadImage(path,'file','GENERAL');
      if(!url||typeof url!=='string'||!/^(https?:\/\/|\/(?!\/))/.test(url))throw new Error('上传未返回有效的头像地址');
      if(this._disposed)return;
      this.setData({avatarUrl:url,avatarPreview:''});
      wx.showToast({title:'上传完成，请保存资料',icon:'none'});
    }catch(err){if(!this._disposed)this.setData({avatarPreview:'',avatarError:err.message||'头像上传失败，可以重试'});}
    finally{if(!this._disposed)this.setData({avatarUploading:false});}
  },
  retryAvatar(){if(this._avatarPath)return this.uploadAvatar(this._avatarPath);},
  onAvatarError(){this.setData({avatarPreview:''});},

  async onSubmit() {
    if (this.data.profileStatus !== 'ready' || this.data.submitting || this.data.avatarUploading) return;
    const { nickname, bio, avatarUrl, selectedTagIds } = this.data;
    if (!nickname.trim()) return wx.showToast({ title: '昵称不能为空', icon: 'none' });

    this.setData({ submitting: true });
    const { http, auth } = getServices();

    try {
      await http.request({
        path: '/users/me/profile',
        method: 'PUT',
        data: { nickname:nickname.trim(), bio: bio || null, avatarUrl: avatarUrl || null, tagIds: selectedTagIds }
      });
      
      const updatedUser = await http.request({ path: '/users/me', method: 'GET' });
      if (auth.setUser) auth.setUser(updatedUser);
      else wx.setStorageSync('moment_sync_user', updatedUser);

      wx.showToast({ title: '保存成功', icon: 'success' });
      setTimeout(() => wx.navigateBack(), 1500);
    } catch (err) {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
