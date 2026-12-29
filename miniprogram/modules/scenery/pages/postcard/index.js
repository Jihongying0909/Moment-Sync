const { getServices } = require('../../../../app');
const { renderPostcard, savePostcardToAlbum, formatDate } = require('../../../../utils/sketchStamp');

Page({
  data: {
    spots: [],
    spotIndex: 0,
    spot: null,
    imagePath: '',
    mode: 'sketch', // sketch | original
    blessingText: '',
    blessingLength: 0,
    visibility: 'PUBLIC', // PUBLIC | PRIVATE
    suggestions: [],
    blessingSource: '',
    blessingLoading: false,
    rendering: false,
    renderedTempPath: '',
    saving: false,
    savedPostcard: null,
    newlyUnlockedStamp: null,
    // 寄给好友会话选择面板
    sharePanelOpen: false,
    conversations: [],
    conversationsLoading: false,
    sendingToId: '',
    sentConversationId: '', selectedRoom:null, shareError:'',
    loading: false,
    error: ''
  },

  onLoad(options) {
    const presetSpotId = options && options.spotId ? String(options.spotId) : '';
    const presetImage = options && options.imageUrl ? decodeURIComponent(String(options.imageUrl)) : '';
    if (presetImage) {
      this.setData({ imagePath: presetImage });
    }
    this.initSpots(presetSpotId);
  },

  initSpots(presetSpotId) {
    const { scenery } = getServices();
    this.setData({ loading: true, error: '' });
    return scenery.listSpots({})
      .then((res) => {
        const spots = res.items || [];
        let spotIndex = 0;
        if (presetSpotId) {
          const foundIdx = spots.findIndex((s) => s.id === presetSpotId);
          if (foundIdx >= 0) spotIndex = foundIdx;
        }
        const chosen = spots[spotIndex] || null;
        this.setData({ spots, spotIndex, spot: chosen });
        if (chosen && chosen.id) {
          return this.hydrateSpotDetail(chosen.id);
        }
        return null;
      })
      .catch((err) => {
        if (presetSpotId) {
          return this.hydrateSpotDetail(presetSpotId);
        }
        this.setData({ error: (err && err.message) || '加载深大风物点位列表失败' });
        return null;
      })
      .finally(() => {
        this.setData({ loading: false });
      });
  },

  hydrateSpotDetail(spotId) {
    const { scenery } = getServices();
    return scenery.getSpotDetail(spotId)
      .then((detail) => {
        const patch = { spot: detail };
        if (!this.data.blessingText && detail.fallbackQuotes && detail.fallbackQuotes.length) {
          patch.blessingText = detail.fallbackQuotes[0];
          patch.blessingLength = detail.fallbackQuotes[0].length;
        }
        if (!this.data.imagePath && detail.coverUrl) {
          patch.imagePath = detail.coverUrl;
        }
        this.setData(patch);
      })
      .catch(() => {});
  },

  onSpotChange(event) {
    const idx = Number(event.detail && event.detail.value) || 0;
    const chosen = this.data.spots[idx] || null;
    if (!chosen) return;
    this.setData({
      spotIndex: idx,
      spot: chosen,
      suggestions: [],
      renderedTempPath: '',
      savedPostcard: null
    });
    this.hydrateSpotDetail(chosen.id);
  },

  onChoosePhoto() {
    if (this.data.rendering || this.data.saving) return;
    if (typeof wx === 'undefined' || typeof wx.chooseMedia !== 'function') {
      this.setData({ error: '当前环境不支持选择图片' });
      return;
    }
    const self = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success(res) {
        const file = res && res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        self.setData({
          imagePath: file.tempFilePath,
          renderedTempPath: '',
          savedPostcard: null,
          error: ''
        });
      }
    });
  },

  onUseSpotCover() {
    const cover = this.data.spot && this.data.spot.coverUrl;
    if (!cover) {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '当前点位暂无默认封面图', icon: 'none' });
      }
      return;
    }
    this.setData({
      imagePath: cover,
      renderedTempPath: '',
      savedPostcard: null,
      error: ''
    });
  },

  onSelectMode(event) {
    const mode = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.mode;
    if (!mode || mode === this.data.mode) return;
    this.setData({ mode, renderedTempPath: '', savedPostcard: null });
  },

  onSelectVisibility(event) {
    const visibility = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.visibility;
    if (!visibility || visibility === this.data.visibility) return;
    // 切换可见性后清空已保存缓存，避免继续复用旧可见性的明信片记录
    this.setData({ visibility, savedPostcard: null });
  },

  onBlessingInput(event) {
    const value = (event.detail && event.detail.value) || '';
    this.setData({
      blessingText: value,
      blessingLength: value.length,
      renderedTempPath: '',
      savedPostcard: null
    });
  },

  onAskAiBlessing() {
    const spot = this.data.spot;
    if (!spot || !spot.id || this.data.blessingLoading) return;
    const { scenery } = getServices();
    this.setData({ blessingLoading: true, error: '' });
    return scenery.generateBlessingSuggestions({
      spotId: spot.id,
      draftText: this.data.blessingText
    }).then((res) => {
      const list = res.suggestions.length ? res.suggestions : (spot.fallbackQuotes || []);
      this.setData({
        suggestions: list,
        blessingSource: res.source
      });
      if (list.length === 0 && typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '暂无寄语建议，请手动输入', icon: 'none' });
      }
    }).catch(() => {
      // 网络/接口暂未就绪时使用点位自带本地兜底寄语，保证演示不中断
      const fallback = (spot.fallbackQuotes && spot.fallbackQuotes.length) ? spot.fallbackQuotes : [];
      this.setData({
        suggestions: fallback,
        blessingSource: 'FALLBACK'
      });
      if (!fallback.length && typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '拾光助手暂不可用，可直接手写寄语', icon: 'none' });
      }
    }).finally(() => {
      this.setData({ blessingLoading: false });
    });
  },

  onApplySuggestion(event) {
    const text = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.text;
    if (!text) return;
    this.setData({
      blessingText: text,
      blessingLength: text.length,
      renderedTempPath: '',
      savedPostcard: null
    });
  },

  onRenderPostcard() {
    const spot = this.data.spot;
    if (!spot) {
      this.setData({ error: '请先选择一个深大风物点位' });
      return Promise.resolve();
    }
    if (!this.data.imagePath) {
      this.setData({ error: '请先选择一张实拍照片或使用点位封面图' });
      return Promise.resolve();
    }
    if (this.data.rendering) return Promise.resolve();

    const { scenery } = getServices();
    this.setData({ rendering: true, error: '' });
    return renderPostcard(this, '#postcardCanvas', {
      imagePath: this.data.imagePath,
      apiBaseUrl: scenery.getApiBaseUrl(),
      mode: this.data.mode,
      spotName: spot.name,
      campusName: spot.campusName,
      stampLabel: spot.stampLabel,
      blessingText: this.data.blessingText,
      dateText: formatDate()
    }).then((tempFilePath) => {
      this.setData({ renderedTempPath: tempFilePath });
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '明信片合成成功', icon: 'success' });
      }
      return tempFilePath;
    }).catch((err) => {
      this.setData({ error: (err && err.message) || 'Canvas 合成失败，请换一张本地照片重试' });
      return '';
    }).finally(() => {
      this.setData({ rendering: false });
    });
  },

  ensureSavedPostcard() {
    if (this.data.savedPostcard && this.data.savedPostcard.rawImageUrl) {
      return Promise.resolve(this.data.savedPostcard);
    }
    const spot = this.data.spot;
    if (!spot || !spot.id) {
      return Promise.reject(new Error('请先选择风物点位'));
    }

    const self = this;
    const { scenery } = getServices();
    const prepareRender = this.data.renderedTempPath
      ? Promise.resolve(this.data.renderedTempPath)
      : this.onRenderPostcard();

    this.setData({ saving: true, error: '' });
    return prepareRender
      .then((tempPath) => {
        if (!tempPath) throw new Error('请先合成明信片图片');
        if (self._uploadedTempPath === tempPath && self._uploadedRemoteUrl) {
          return self._uploadedRemoteUrl;
        }
        return scenery.uploadPostcardImage(tempPath).then((url) => {
          self._uploadedTempPath = tempPath;
          self._uploadedRemoteUrl = url;
          return url;
        });
      })
      .then((remoteImageUrl) => scenery.savePostcard({
        spotId: spot.id,
        imageUrl: remoteImageUrl,
        blessingText: self.data.blessingText,
        templateCode: 'VERTICAL_STAMP_34',
        visibility: self.data.visibility
      }))
      .then((res) => {
        const saved = res.postcard || {
          id: '',
          spotId: spot.id,
          spotName: spot.name,
          campus: spot.campus,
          imageUrl: self._uploadedRemoteUrl,
          rawImageUrl: self._uploadedRemoteUrl,
          blessingText: self.data.blessingText,
          stampLabel: spot.stampLabel
        };
        self.setData({
          savedPostcard: saved,
          newlyUnlockedStamp: res.newlyUnlockedStamp || null
        });
        return saved;
      })
      .finally(() => {
        self.setData({ saving: false });
      });
  },

  onSavePostcard() {
    if (this.data.saving || this.data.rendering) return;
    return this.ensureSavedPostcard()
      .then((saved) => {
        if (!this.data.newlyUnlockedStamp && typeof wx !== 'undefined' && wx.showToast) {
          const pendingPublic = saved && saved.visibility === 'PUBLIC' && saved.status === 'PENDING';
          wx.showToast({
            title: pendingPublic ? '已存档，公开展示待审核' : '明信片已存档并点亮日戳',
            icon: pendingPublic ? 'none' : 'success'
          });
        }
      })
      .catch((err) => {
        this.setData({ error: (err && err.message) || '保存明信片失败，请稍后重试' });
      });
  },

  onPreviewRendered() {
    if (!this.data.renderedTempPath) return;
    if (typeof wx !== 'undefined' && typeof wx.previewImage === 'function') {
      require('../../../../services/cloud-images').preview({
        current: this.data.renderedTempPath,
        urls: [this.data.renderedTempPath]
      });
    }
  },

  onSaveToAlbum() {
    if (!this.data.renderedTempPath) {
      if (typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '请先点击「合成明信片」', icon: 'none' });
      }
      return;
    }
    savePostcardToAlbum(this.data.renderedTempPath).catch(() => {});
  },

  onUnload() { this._panel=null; },

  async onOpenSharePanel() {
    if (this.data.saving || this.data.rendering || this.data.sendingToId || this.data.conversationsLoading) return;
    const panel=this._panel={};
    this.setData({conversationsLoading:true, conversations:[],selectedRoom:null,sentConversationId:'',shareError:'',error:''});
    try {
      await this.ensureSavedPostcard();
      if(this._panel!==panel)return;
      this.setData({sharePanelOpen:true});
      const conversations=await getServices().scenery.listConversationsForShare();
      if(this._panel===panel)this.setData({conversations});
    } catch(err) {
      if(this._panel===panel)this.setData({[this.data.sharePanelOpen?'shareError':'error']:err.message||'准备寄出明信片失败'});
    } finally {
      if(this._panel===panel)this.setData({conversationsLoading:false});
    }
  },

  onCloseSharePanel() {
    if(this.data.sendingToId)return;
    this._panel=null;
    this.setData({sharePanelOpen:false,conversationsLoading:false});
  },

  chooseRoom(event) {
    if (!this.data.sharePanelOpen || this.data.sendingToId || this.data.sentConversationId) return;
    const selectedRoom=this.data.conversations.find(r=>r.id===event.currentTarget.dataset.id);
    this.setData({selectedRoom:selectedRoom||null,shareError:''});
  },

  async onSendToConversation() {
    const {selectedRoom:room, savedPostcard:saved,spot}=this.data;
    const panel=this._panel;
    if (!panel || !this.data.sharePanelOpen || !room || !saved || !spot ||
        this.data.sendingToId || this.data.sentConversationId ||
        !this.data.conversations.some(r=>r.id===room.id))return;
    this.setData({sendingToId:room.id,shareError:''});
    try {
      await getServices().scenery.sendPostcardToConversation(room.id,{
      postcardId: saved.id,
      spotId: spot.id,
      spotName: spot.name,
      campus: spot.campus,
      imageUrl: saved.rawImageUrl || saved.imageUrl,
      blessingText: this.data.blessingText,
      stampLabel: spot.stampLabel
      });
      if(panel===this._panel)this.setData({sentConversationId:room.id});
    } catch(err) {
      if(panel===this._panel)this.setData({shareError:err.message||'寄出失败，请重试'});
    } finally {
      if(panel===this._panel)this.setData({sendingToId:''});
    }
  },

  onEnterChatRoom(event) {
    const cid = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!cid) return;
    this.setData({ sharePanelOpen: false });
    const { router } = getServices();
    return router.openChatRoom(cid);
  },

  onCloseStampModal() {
    this.setData({ newlyUnlockedStamp: null });
  },

  noop() {}
});
