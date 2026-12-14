// 好友单聊 / 群聊聊天室（郑凯柔 · 第二周「消息」模块 + 第三周明信片气泡补齐）。
// 1. 消息流支持 文字 / 图片（上传后发送）/ 印记卡片（POST_CARD）/ 实拍明信片（POSTCARD）四类；
// 2. 群聊展示群名与「群设置」入口，单聊展示对方昵称；
// 3. 发送优先走 WebSocket（sendChatMessage），未连接时自动降级为 HTTP 兜底；
// 4. 历史分页、BIGINT 排序、断线重连补拉与已读上报沿用既有约定，避免回归；
// 5. 第三周 POSTCARD 按手册 3.2 节解析 content JSON，支持预览、保存相册与跳转风物墙。

const { getServices } = require('../../../../app');

function compareMessageIds(first, second) {
  return first.length - second.length || first.localeCompare(second);
}

function safeDecode(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (!text.includes('%')) return text;
  try {
    return decodeURIComponent(text);
  } catch (_) {
    return text;
  }
}

function formatChatTime(value) {
  const text = String(value === undefined || value === null ? '' : value).trim();
  if (!text) return '';
  const match = text.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);
  if (match) return `${match[2]}-${match[3]} ${match[4]}`;
  return text.length > 16 ? text.slice(0, 16) : text;
}

function stringValue(value) {
  return String(value === undefined || value === null ? '' : value);
}

// 明信片 content 是 JSON 字符串，严格按手册 3.2 节字段读取，ID 一律保持字符串。
function parsePostcardContent(content) {
  if (content && typeof content === 'object' && !Array.isArray(content)) return content;
  const text = stringValue(content).trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function postcardCampusLabel(campus) {
  return stringValue(campus).toUpperCase() === 'LIHU' ? '丽湖校区' : '粤海校区';
}

// 把后端消息补成可直接渲染的字段，主键与排序字段保持原样不做数字转换。
function decorateChatMessage(message, myId, resolveAsset, context = {}) {
  const source = message && typeof message === 'object' ? message : {};
  const messageType = stringValue(source.messageType || source.message_type || 'TEXT').toUpperCase();
  const postCard = source.postCard && typeof source.postCard === 'object' ? source.postCard : null;
  const postcard = messageType === 'POSTCARD' ? parsePostcardContent(source.content) : null;
  const isSelf = myId !== '' && stringValue(source.senderId || '') === String(myId);
  const fallbackCardText = stringValue(source.content || '帖子暂不可用');
  const resolve = typeof resolveAsset === 'function'
    ? resolveAsset
    : (value) => stringValue(value);
  const senderObj = source.sender && typeof source.sender === 'object' ? source.sender : null;
  const rawSenderName = stringValue(
    source.senderNickname
    || source.sender_nickname
    || source.senderName
    || (senderObj && (senderObj.nickname || senderObj.username))
    || (isSelf ? context.myName : context.peerName)
  ).trim();
  const rawAvatar = stringValue(
    source.senderAvatar
    || source.sender_avatar
    || source.avatarUrl
    || (senderObj && (senderObj.avatarUrl || senderObj.avatar_url))
    || (isSelf ? context.myAvatar : '')
  ).trim();
  const senderName = rawSenderName || (isSelf ? '我' : '好友');
  return Object.assign({}, source, {
    messageType,
    isSelf,
    isEmpty: false,
    senderName,
    avatarUrl: rawAvatar ? resolve(rawAvatar) : '',
    avatarInitial: senderName.slice(0, 1) || (isSelf ? '我' : '友'),
    text: messageType === 'TEXT' ? stringValue(source.content) : '',
    imageUrl: messageType === 'IMAGE' ? resolve(source.content) : '',
    isPostCard: messageType === 'POST_CARD',
    cardAvailable: messageType === 'POST_CARD' ? Boolean(source.cardAvailable) : false,
    cardTitle: postCard && postCard.title ? stringValue(postCard.title) : fallbackCardText,
    cardImage: postCard && postCard.imageUrl ? resolve(postCard.imageUrl) : '',
    cardPostId: postCard && postCard.id ? stringValue(postCard.id) : '',
    isPostcard: messageType === 'POSTCARD',
    postcardId: postcard ? stringValue(postcard.postcardId) : '',
    postcardSpotId: postcard ? stringValue(postcard.spotId) : '',
    postcardSpotName: postcard ? stringValue(postcard.spotName) || '深大风物' : '',
    postcardCampusLabel: postcard ? postcardCampusLabel(postcard.campus) : '',
    postcardImageUrl: postcard ? resolve(postcard.imageUrl) : '',
    postcardBlessing: postcard ? stringValue(postcard.blessingText) : '',
    postcardStampLabel: postcard ? stringValue(postcard.stampLabel) || '荔园' : '',
    postcardSentDate: postcard ? stringValue(postcard.sentDate) : '',
    timeText: formatChatTime(source.createdAt || source.created_at)
  });
}

// 网络图先下载到本地临时文件，再交给微信保存到相册。
function saveImageToAlbum(url) {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.saveImageToPhotosAlbum !== 'function') {
      return reject(new Error('当前环境不支持保存到相册'));
    }
    const save = (filePath) => wx.saveImageToPhotosAlbum({
      filePath,
      success: resolve,
      fail: reject
    });
    if (/^https?:\/\//i.test(url) && typeof wx.downloadFile === 'function') {
      wx.downloadFile({
        url,
        success: (res) => {
          if (res && res.statusCode === 200 && res.tempFilePath) return save(res.tempFilePath);
          reject(new Error('明信片图片下载失败'));
        },
        fail: reject
      });
      return;
    }
    save(url);
  });
}

function chooseOneImage() {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined') return resolve('');
    if (typeof wx.chooseMedia === 'function') {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        success: res => resolve(((res.tempFiles || [])[0] || {}).tempFilePath || ''),
        fail: () => resolve('')
      });
      return;
    }
    if (typeof wx.chooseImage === 'function') {
      wx.chooseImage({
        count: 1,
        success: res => resolve(((res.tempFilePaths || [])[0]) || ''),
        fail: () => resolve('')
      });
      return;
    }
    reject(new Error('当前环境不支持选择图片'));
  });
}

Page({
  data: {
    conversationId: '',
    conversationType: 'DIRECT',
    isGroup: false,
    groupName: '',
    peerName: '',
    ownerId: '',
    messages: [],
    sending: false,
    sendError: '',
    inputText: '',
    keyboardHeight: 0,
    status: 'connecting',
    myId: '',
    myName: '',
    myAvatar: '',
    scrollIntoView: ''
  },

  wsListener: null,
  statusListener: null,
  historyRequestId: 0,
  latestHistoryId: '',

  // 统一在这里做渲染字段补全，并按需把站内图片路径解析成可访问地址。
  decorateChatMessage(message) {
    const { scenery } = getServices();
    const resolveAsset = (url) => {
      const raw = stringValue(url);
      if (scenery && typeof scenery.resolveAssetUrl === 'function') {
        const base = typeof scenery.getApiBaseUrl === 'function' ? scenery.getApiBaseUrl() : '';
        return scenery.resolveAssetUrl(raw, base);
      }
      return raw;
    };
    return decorateChatMessage(message, this.data.myId, resolveAsset, {
      myName: this.data.myName,
      myAvatar: this.data.myAvatar,
      peerName: this.data.peerName
    });
  },

  onLoad(options) {
    const { auth } = getServices();
    const user = auth.getUser() || {};
    const opts = options || {};

    if (!opts.id) {
      wx.showToast({ title: '缺少会话ID', icon: 'none' });
      return wx.navigateBack();
    }

    const conversationType = String(opts.type || 'DIRECT').toUpperCase() === 'GROUP' ? 'GROUP' : 'DIRECT';
    const isGroup = conversationType === 'GROUP';
    this.setData({
      conversationId: String(opts.id),
      conversationType,
      isGroup,
      groupName: isGroup ? safeDecode(opts.name) : '',
      peerName: !isGroup ? safeDecode(opts.name || opts.peerName) : '',
      ownerId: String(opts.ownerId || ''),
      myId: String(user.id === undefined || user.id === null ? '' : user.id),
      myName: stringValue(user.nickname || user.username),
      myAvatar: stringValue(user.avatarUrl || user.avatar_url)
    });

    this.initWebSocket();
    return this.loadHistory();
  },

  onUnload() {
    this.historyRequestId++;
    if (this.wsListener) this.wsListener();
    if (this.statusListener) this.statusListener();
  },

  async loadHistory() {
    const { http } = getServices();
    const requestId = ++this.historyRequestId;
    const previousHistoryId = this.latestHistoryId;
    const path = `/chats/conversations/${this.data.conversationId}/messages?pageSize=20`;
    try {
      const history = [];
      let beforeId = '';
      do {
        const res = await http.request({
          path: beforeId ? `${path}&beforeId=${beforeId}` : path,
          method: 'GET'
        });
        if (requestId !== this.historyRequestId) return;
        history.push(...(res.items || []));
        if (!previousHistoryId || !res.hasMore || !res.nextBeforeId) break;
        beforeId = String(res.nextBeforeId);
      } while (compareMessageIds(beforeId, previousHistoryId) > 0);

      if (history.length) this.latestHistoryId = String(history[0].id);
      const messagesById = new Map(this.data.messages.map(msg => [String(msg.id), msg]));
      for (const message of history) {
        messagesById.set(String(message.id), this.decorateChatMessage(message));
      }
      const messages = [...messagesById.values()]
        .sort((first, second) => compareMessageIds(String(first.id), String(second.id)));
      this.setData({ messages }, () => {
        this.markAsRead();
        this.scrollToBottom();
      });
    } catch (err) {
      if (requestId !== this.historyRequestId) return;
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    }
  },

  initWebSocket() {
    const { ws } = getServices();

    this.setData({ status: ws.getStatus().state });
    this.statusListener = ws.onStatus((res) => {
      const previousState = this.data.status;
      this.setData({ status: res.state });
      if (res.state === 'connected' && previousState !== 'connected') {
        this.loadHistory();
      } else if (res.state === 'closed') {
        wx.showToast({ title: '无法连接聊天服务器', icon: 'none' });
      }
    });

    this.wsListener = ws.onMessage((frame) => {
      if (!frame) return;
      // ACK 是发送者的回执，MESSAGE 是投递帧；两者按消息 ID 去重，避免同一条消息插入两次。
      if (frame.type === 'MESSAGE' || frame.type === 'ACK') {
        const data = frame.data;
        if (data && String(data.conversationId) === String(this.data.conversationId)) {
          this.appendMessage(data);
        }
      } else if (frame.type === 'AUTH_OK') {
        this.markAsRead();
      }
    });

    ws.connect();
  },

  appendMessage(msg) {
    if (!msg || msg.id === undefined || msg.id === null) return;
    const exists = this.data.messages.find(m => String(m.id) === String(msg.id));
    if (exists) return;

    this.setData({
      messages: [...this.data.messages, this.decorateChatMessage(msg)]
    }, () => {
      this.scrollToBottom();
      this.markAsRead();
    });
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value, sendError: '' });
  },

  onKeyboardHeightChange(e) {
    const height = Number((e && e.detail && e.detail.height) || 0);
    const nextHeight = Number.isFinite(height) && height > 0 ? Math.round(height) : 0;
    if (nextHeight !== this.data.keyboardHeight) {
      this.setData({ keyboardHeight: nextHeight });
      if (nextHeight > 0) this.scrollToBottom();
    }
  },

  onTapStatusAction() {
    const { ws, router, auth } = getServices();
    if (this.data.status === 'authenticationRequired') {
      if (auth && typeof auth.requireLogin === 'function') return auth.requireLogin();
      if (router && typeof router.openLogin === 'function') return router.openLogin();
      return;
    }
    if (ws && typeof ws.connect === 'function') {
      ws.connect();
    }
    return this.loadHistory();
  },

  // 统一发送出口：优先 WebSocket 实时发送，未连接时退回 HTTP 兜底。
  dispatchSend(payload) {
    const { ws, http } = getServices();
    this.setData({ sendError: '' });
    const requestId = ws && typeof ws.sendChatMessage === 'function'
      ? ws.sendChatMessage(Object.assign({ conversationId: this.data.conversationId }, payload))
      : '';
    if (requestId) {
      // 已交给实时通道，等待 ACK/MESSAGE 帧回填，避免本地重复插入。
      return Promise.resolve(true);
    }
    return http.request({
      path: `/chats/conversations/${this.data.conversationId}/messages`,
      method: 'POST',
      data: payload
    }).then((message) => {
      this.appendMessage(message);
      return true;
    }).catch((err) => {
      const msg = (err && err.message) || '发送失败，请稍后重试';
      this.setData({ sendError: msg });
      wx.showToast({ title: msg, icon: 'none' });
      return false;
    });
  },

  async onSend() {
    const content = this.data.inputText.trim();
    if (!content || this.data.sending) return;

    this.setData({ sending: true });
    try {
      const ok = await this.dispatchSend({ messageType: 'TEXT', content });
      if (ok) this.setData({ inputText: '' });
    } finally {
      this.setData({ sending: false });
    }
  },

  async onSendImage() {
    if (this.data.sending) return;
    let tempFilePath = '';
    try {
      tempFilePath = await chooseOneImage();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '无法选择图片', icon: 'none' });
      return;
    }
    if (!tempFilePath) return;

    const { http } = getServices();
    this.setData({ sending: true });
    try {
      wx.showLoading({ title: '上传中...' });
      const imageUrl = await http.uploadImage(tempFilePath, 'file', 'CHAT');
      await this.dispatchSend({ messageType: 'IMAGE', content: imageUrl });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '图片发送失败', icon: 'none' });
    } finally {
      wx.hideLoading();
      this.setData({ sending: false });
    }
  },

  onSharePostCard() {
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '分享印记到聊天',
      editable: true,
      placeholderText: '输入要分享的印记 ID',
      success: (res) => {
        if (res.confirm && res.content) this.sendPostCard(res.content);
      }
    });
  },

  async sendPostCard(refPostId) {
    const postId = String(refPostId || '').trim();
    if (!/^[1-9]\d*$/.test(postId)) {
      return wx.showToast({ title: '印记 ID 无效', icon: 'none' });
    }
    if (this.data.sending) return;

    this.setData({ sending: true });
    try {
      await this.dispatchSend({ messageType: 'POST_CARD', refPostId: postId });
    } finally {
      this.setData({ sending: false });
    }
  },

  onOpenPostCard(e) {
    const postId = e.currentTarget.dataset.postId;
    if (!postId) return;
    return getServices().router.openDetail(postId);
  },

  onPreviewImage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url || typeof wx === 'undefined' || typeof wx.previewImage !== 'function') return;
    wx.previewImage({ current: url, urls: [url] });
  },

  // 明信片底部「查看风物墙」：跨分包导航统一走主包路由。
  onOpenScenerySpot(e) {
    const spotId = stringValue(e.currentTarget.dataset.spotId);
    if (!spotId) return;
    const { router } = getServices();
    if (router && typeof router.openScenerySpot === 'function') {
      return router.openScenerySpot(spotId);
    }
    return wx.navigateTo({
      url: `/modules/scenery/pages/spot-detail/index?spotId=${encodeURIComponent(spotId)}`
    });
  },

  // 长按明信片图片或点保存按钮都走这里，网络图先下载再存相册。
  onSavePostcard(e) {
    const url = stringValue(e.currentTarget.dataset.url);
    if (!url) return;
    wx.showLoading({ title: '保存中...' });
    return saveImageToAlbum(url).then(() => {
      wx.hideLoading();
      wx.showToast({ title: '已保存到相册', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    });
  },

  onOpenGroupSettings() {
    const { router } = getServices();
    if (router && typeof router.openChatSettings === 'function') {
      return router.openChatSettings(this.data.conversationId, {
        name: this.data.groupName,
        ownerId: this.data.ownerId
      });
    }
    return wx.navigateTo({
      url: `/modules/chat/pages/settings/index?id=${this.data.conversationId}`
        + `&name=${encodeURIComponent(this.data.groupName)}&ownerId=${encodeURIComponent(this.data.ownerId)}`
    });
  },

  markAsRead() {
    const msgs = this.data.messages;
    if (msgs.length === 0) return;
    const lastMsg = msgs[msgs.length - 1];
    const { ws } = getServices();
    ws.sendRead({
      conversationId: this.data.conversationId,
      lastReadMessageId: lastMsg.id
    });
  },

  scrollToBottom() {
    const msgs = this.data.messages;
    if (msgs.length === 0) return;
    const lastId = `msg-${msgs[msgs.length - 1].id}`;
    this.setData({ scrollIntoView: lastId });
  }
});
