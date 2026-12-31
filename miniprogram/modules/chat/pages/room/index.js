// 好友单聊 / 群聊聊天室（郑凯柔 · 第二周「消息」模块 + 第三周明信片气泡补齐）。
// 1. 消息流支持 文字 / 图片（上传后发送）/ 印记卡片（POST_CARD）/ 实拍明信片（POSTCARD）四类；
// 2. 群聊展示群名与「群设置」入口，单聊展示对方昵称；
// 3. 发送优先走 WebSocket（sendChatMessage），未连接时自动降级为 HTTP 兜底；
// 4. 历史分页、BIGINT 排序、断线重连补拉与已读上报沿用既有约定，避免回归；
// 5. 第三周 POSTCARD 按手册 3.2 节解析 content JSON，支持预览、保存相册与跳转风物墙。
// 6. 第四周界面优化：真实头像、逐条发送状态（发送中 / 已送达 / 失败可重试）、
//    输入栏键盘避让、小屏适配、更克制的连接状态提示，以及输入框一行到三行自适应。

const { getServices } = require('../../../../app');

// 与后端 ChatMessages 的 codePointCount 一致，限制单次发送，不截断编辑中的草稿。
const MESSAGE_LIMIT = 2000;

function messageContent(text, quote) {
  const body = text.trim();
  return quote ? '「' + quote + '」\n' + body : body;
}

function messageLength(text, quote) {
  return Array.from(messageContent(text, quote)).length;
}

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

// 真实消息 ID 才是 BIGINT 字符串；本地占位 ID 只用于逐条发送状态，不能作为已读游标。
function isRealMessageId(value) {
  return /^[1-9]\d*$/.test(stringValue(value));
}

function formatNowForChat() {
  const date = new Date();
  const pad = (n) => `0${n}`.slice(-2);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function normalizeMemberList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  if (payload && Array.isArray(payload.members)) return payload.members;
  if (payload && Array.isArray(payload.list)) return payload.list;
  return [];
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
// avatarOptions 提供本人 / 对方 / 群成员头像映射，取不到时由 WXML 回退默认图。
function decorateChatMessage(message, myId, resolveAsset, avatarOptions = {}) {
  const source = message && typeof message === 'object' ? message : {};
  const messageType = stringValue(source.messageType || source.message_type || 'TEXT').toUpperCase();
  const postCard = source.postCard && typeof source.postCard === 'object' ? source.postCard : null;
  const postcard = messageType === 'POSTCARD' ? parsePostcardContent(source.content) : null;
  const senderId = stringValue(source.senderId || source.sender_id || '');
  const isSelf = myId !== '' && senderId === String(myId);
  const fallbackCardText = stringValue(source.content || '帖子暂不可用');
  const resolve = typeof resolveAsset === 'function'
    ? resolveAsset
    : (value) => stringValue(value);
  const memberAvatars = avatarOptions.memberAvatars && typeof avatarOptions.memberAvatars === 'object'
    ? avatarOptions.memberAvatars : {};
  let rawAvatar = '';
  if (isSelf) {
    rawAvatar = stringValue(avatarOptions.myAvatar || source.senderAvatar || source.avatarUrl || '');
  } else {
    rawAvatar = stringValue(memberAvatars[senderId] || source.senderAvatar || source.avatarUrl || '');
    if (!rawAvatar && !avatarOptions.isGroup) rawAvatar = stringValue(avatarOptions.peerAvatar || '');
  }
  return Object.assign({}, source, {
    senderId,
    messageType,
    isSelf,
    isEmpty: false,
    text: messageType === 'TEXT' ? stringValue(source.content) : '',
    imageUrl: messageType === 'IMAGE' ? stringValue(source.content) : '',
    isPostCard: messageType === 'POST_CARD',
    cardAvailable: messageType === 'POST_CARD' ? Boolean(source.cardAvailable) : false,
    cardTitle: postCard && postCard.title ? stringValue(postCard.title) : fallbackCardText,
    cardImage: postCard && postCard.imageUrl ? stringValue(postCard.imageUrl) : '',
    cardPostId: postCard && postCard.id ? stringValue(postCard.id) : '',
    cardExcerpt: postCard && postCard.excerpt ? stringValue(postCard.excerpt) : '',
    cardLocation: postCard && postCard.campusLocation ? stringValue(postCard.campusLocation) : '',
    cardMediaCount: postCard && Number(postCard.mediaCount) > 1 ? Number(postCard.mediaCount) : 0,
    cardAuthor: postCard && postCard.author && postCard.author.nickname ? stringValue(postCard.author.nickname) : '拾光同学',
    cardAuthorAvatar: postCard && postCard.author && postCard.author.avatarUrl ? resolve(postCard.author.avatarUrl) : '',
    isPostcard: messageType === 'POSTCARD',
    postcardId: postcard ? stringValue(postcard.postcardId) : '',
    postcardSpotId: postcard ? stringValue(postcard.spotId) : '',
    postcardSpotName: postcard ? stringValue(postcard.spotName) || '深大风物' : '',
    postcardCampusLabel: postcard ? postcardCampusLabel(postcard.campus) : '',
    postcardImageUrl: postcard ? resolve(postcard.imageUrl) : '',
    postcardBlessing: postcard ? stringValue(postcard.blessingText) : '',
    postcardStampLabel: postcard ? stringValue(postcard.stampLabel) || '荔园' : '',
    postcardSentDate: postcard ? stringValue(postcard.sentDate) : '',
    timeText: formatChatTime(source.createdAt || source.created_at),
    avatarUrl: rawAvatar ? resolve(rawAvatar) : '',
    sendState: stringValue(source.sendState || ''),
    localKey: stringValue(source.localKey || ''),
    failedTip: stringValue(source.failedTip || '')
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
    openPerson: require('../../../../services/open-person'),

  data: {
    conversationId: '',
    conversationType: 'DIRECT',
    isGroup: false,
    groupName: '',
    peerName: '',
    ownerId: '',
    myAvatar: '',
    peerAvatar: '',
    memberAvatars: {},
    messages: [],
    sending: false,
    gallery:false,archiveDay:'',archiveRows:[],archiveBusy:false,archiveError:'',archiveNext:'',
    sharing:false, sharePage:1, shareRows:[], shareMore:false, shareBusy:false, shareError:'',
    inputText: '', memberNames:{}, finding:false, recordQuery:'', hits:[], kind:0,
    kinds:['全部','文字','图片','明信片','印记'], faces:['😊','😂','🥹','🥳','🤔','😴','😭','🤗','👍','👏','🙌','💪','❤️','🌷','🍀','☀️','🌙','📷','✨','🎓'], showFaces:false,
    inputHeight: 72, quote: '', messageLimit: MESSAGE_LIMIT, messageLength: 0,
    status: 'connecting',
    myId: '',
    scrollIntoView: '', newBelow:0,
    hasMoreHistory: true,
    loadingOlder: false
  },

  wsListener: null,
  statusListener: null,
  historyRequestId: 0,
  latestHistoryId: '',
  olderRequestId: 0,
  pendingSeq: 0,
  pendingByRequest: {},
  pendingPayloads: {},
  pendingTimers: {},
  membersLoaded: false,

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
    const avatarOptions = {
      myAvatar: this.data.myAvatar,
      peerAvatar: this.data.peerAvatar,
      memberAvatars: this.data.memberAvatars,
      isGroup: this.data.isGroup
    };
    return decorateChatMessage(message, this.data.myId, resolveAsset, avatarOptions);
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
      peerAvatar: !isGroup ? safeDecode(opts.peerAvatar) : '',
      ownerId: String(opts.ownerId || ''),
      myId: String(user.id === undefined || user.id === null ? '' : user.id),
      myAvatar: stringValue(user.avatarUrl || user.avatar_url || '')
    });

    if(this.data.myId && typeof getApp==='function'){
      const app=getApp();
      this.drafts=app.chatDrafts || (app.chatDrafts={});
      this.draftKey=this.data.myId+':'+this.data.conversationId;
      this.updateComposer(this.drafts[this.draftKey] || '');
    }
    if(this.draftKey){
      try{
        const stored=wx.getStorageSync('draft.'+this.draftKey);
        if (typeof stored === 'string' && !this.data.inputText) this.updateComposer(stored);
      }catch(_){}
    }
    this.initWebSocket();
    return this.loadHistory();
  },

  onHide() {
    if(this.saveTimer)clearTimeout(this.saveTimer);this.saveDraft(this.data.inputText);
    clearTimeout(this.photoTimer);
    this.hidden = true;
    this.historyRequestId++;
    this.olderRequestId++;
    this.loadingHistory = false;
  },

  onShow() {
    if (!this.hidden) return;
    this.hidden = false;
    // 离开页面时已作废上翻请求，返回后允许从原游标重试。
    if (this.data.loadingOlder) this.setData({ loadingOlder: false });
    return this.loadHistory();
  },

  onUnload() {
    this.onHide();
    if (this.pollListener) this.pollListener();
    if (this.wsListener) this.wsListener();
    if (this.statusListener) this.statusListener();
    Object.keys(this.pendingTimers).forEach((key) => clearTimeout(this.pendingTimers[key]));
    this.pendingTimers = {};
  },

  // 名册接口单聊、群聊都可读；用发送者 ID 映射真实头像，避免每条消息写死默认图。
  loadMemberAvatars() {
    const { http, scenery } = getServices();
    if (!http || typeof http.request !== 'function') return Promise.resolve();
    return http.request({
      path: `/chats/conversations/${this.data.conversationId}/members`,
      method: 'GET'
    }).then((res) => {
      const base = scenery && typeof scenery.getApiBaseUrl === 'function' ? scenery.getApiBaseUrl() : '';
      const resolve = (url) => (scenery && typeof scenery.resolveAssetUrl === 'function'
        ? scenery.resolveAssetUrl(stringValue(url), base)
        : stringValue(url));
      const map = {}, names={};
      normalizeMemberList(res).forEach((member) => {
        if (!member || typeof member !== 'object') return;
        const user = member.user && typeof member.user === 'object' ? member.user : member;
        const id = stringValue(user.id || member.userId || '');
        const avatar = stringValue(user.avatarUrl || user.avatar_url || member.avatarUrl || '');
        if(id && user.nickname)names[id]=user.nickname;
        if (id && avatar) map[id] = resolve(avatar);
      });
      this.setData({ memberAvatars: map,memberNames:names }, () => {this.repaintMessages();if(this.data.finding)this.findRecords();});
    }).catch(() => {});
  },

  // 头像异步到达后只重算渲染字段，不动消息顺序与本地发送状态。
  repaintMessages() {
    this.setData({
      messages: this.data.messages.map(message => this.decorateChatMessage(message))
    });
  },

  async loadHistory({ polling = false } = {}) {
    if (this.hidden || (polling && this.loadingHistory)) return;
    this.loadingHistory = true;
    const { http } = getServices();
    const requestId = ++this.historyRequestId;
    const previousHistoryId = this.latestHistoryId;
    const path = `/chats/conversations/${this.data.conversationId}/messages?pageSize=20`;
    try {
      const history = [];
      let beforeId = '';
      let lastHasMore = false;
      do {
        const res = await http.request({
          path: beforeId ? `${path}&beforeId=${beforeId}` : path,
          method: 'GET'
        });
        if (requestId !== this.historyRequestId) return;
        history.push(...(res.items || []));
        lastHasMore = Boolean(res.hasMore);
        if (!previousHistoryId || !res.hasMore || !res.nextBeforeId) break;
        beforeId = String(res.nextBeforeId);
      } while (compareMessageIds(beforeId, previousHistoryId) > 0);

      // 首次打开空会话后也要补齐下一次轮询前的多页消息。
      this.latestHistoryId = history.length ? String(history[0].id) : '0';
      if (polling && this.latestHistoryId === previousHistoryId) {
        this.markAsRead();
        return;
      }
      const messagesById = new Map(this.data.messages.map(msg => [String(msg.id), msg]));
      for (const message of history) {
        messagesById.set(String(message.id), this.decorateChatMessage(message));
      }
      const messages = [...messagesById.values()]
        .sort((first, second) => compareMessageIds(String(first.id), String(second.id)));
      const historyPatch = { messages };
      // 只有后端明确没有更早消息时才标记加载完；增量同步覆盖到已加载最小 ID 不代表没有更早历史。
      if (!previousHistoryId || !lastHasMore) historyPatch.hasMoreHistory = lastHasMore;
      const oldIds=new Set(this.data.messages.map(m=>String(m.id)));
      const added=messages.filter(m=>!oldIds.has(String(m.id))&&!m.isSelf&&isRealMessageId(m.id)).length;
      this.setData(historyPatch, () => {
        this.incoming(added);
        // 头像名册不影响消息链路，首屏加载完再取，避免占用历史分页请求顺序。
        if (!this.membersLoaded) {
          this.membersLoaded = true;
          setTimeout(() => this.loadMemberAvatars(), 0);
        }
      });
    } catch (err) {
      if (requestId !== this.historyRequestId || polling) return;
      wx.showToast({ title: '加载历史失败', icon: 'none' });
    } finally {
      if (requestId === this.historyRequestId) this.loadingHistory = false;
    }
  },

  // 上翻到顶部时按 beforeId 拉取更早一页，并锚定到原第一条消息，避免视图跳位。
  onScrollToUpper() {
    return this.loadOlderHistory();
  },

  async loadOlderHistory() {
    if (this.data.loadingOlder || !this.data.hasMoreHistory || this.hidden) return;
    const messages = this.data.messages || [];
    const oldest = messages.find(msg => /^\d+$/.test(String(msg.id || '')));
    if (!oldest) return;
    const beforeId = String(oldest.id);
    // 轮询、重连只刷新最新消息，不应使正在加载的历史页失效。
    const requestId = ++this.olderRequestId;
    this.setData({ loadingOlder: true });
    const { http } = getServices();
    try {
      const res = await http.request({
        path: `/chats/conversations/${this.data.conversationId}/messages?pageSize=20&beforeId=${beforeId}`,
        method: 'GET'
      });
      if (requestId !== this.olderRequestId || this.hidden) return;
      const older = res.items || [];
      // 请求期间可能有新消息到达，按实时消息列表合并，避免旧快照覆盖掉新消息。
      const currentMessages = this.data.messages || [];
      const messagesById = new Map(currentMessages.map(msg => [String(msg.id), msg]));
      older.forEach(msg => messagesById.set(String(msg.id), this.decorateChatMessage(msg)));
      const merged = [...messagesById.values()]
        .sort((first, second) => compareMessageIds(String(first.id), String(second.id)));
      this.setData({
        messages: merged,
        hasMoreHistory: Boolean(res.hasMore),
        loadingOlder: false,
        scrollIntoView: ''
      }, () => {
        if (requestId !== this.olderRequestId || this.hidden) return;
        this.setData({ scrollIntoView: `msg-${beforeId}` });
      });
    } catch (err) {
      if (requestId !== this.olderRequestId || this.hidden) return;
      this.setData({ loadingOlder: false });
      wx.showToast({ title: '加载更早消息失败', icon: 'none' });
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
      } else if (res.state === 'closed' && !this.hidden) {
        wx.showToast({ title: '无法连接聊天服务器', icon: 'none' });
      }
    });

    this.wsListener = ws.onMessage((frame) => {
      if (!frame) return;
      // ACK 是发送者的回执，MESSAGE 是投递帧；两者按消息 ID 去重，避免同一条消息插入两次。
      if (frame.type === 'MESSAGE' || frame.type === 'ACK') {
        const data = frame.data;
        const requestId = stringValue(frame.requestId || (data && data.requestId));
        // ACK 靠 requestId 认领本地占位消息，不依赖回执里是否带会话号。
        if (frame.type === 'ACK' && requestId && this.pendingByRequest[requestId]) {
          this.settlePending(requestId, data);
          return;
        }
        if (data && String(data.conversationId) === String(this.data.conversationId)) {
          // 同一条消息的 ACK 和推送可能交错，已显示的消息不能再认领另一条同文气泡。
          if (this.data.messages.some(msg => String(msg.id) === String(data.id))) return;
          const localKey = this.matchPendingByMessage(data);
          if (localKey) {
            this.settlePendingByLocalKey(localKey, data);
          } else {
            this.appendMessage(data);
          }
        }
      } else if (frame.type === 'ERROR') {
        const requestId = stringValue(frame.requestId || (frame.data && frame.data.requestId));
        const tip = stringValue(frame.message || (frame.data && frame.data.message)) || '发送失败，请重试';
        if (requestId && this.pendingByRequest[requestId]) {
          this.failPending(requestId, tip);
        }
        if (Number(frame.code) === 40301 && typeof wx !== 'undefined' && typeof wx.showToast === 'function') {
          wx.showToast({ title: tip, icon: 'none' });
        }
      } else if (frame.type === 'AUTH_OK') {
        this.markAsRead();
      }
    });

    ws.connect();
    if (typeof ws.onPoll === 'function') {
      this.pollListener = ws.onPoll(() => this.loadHistory({ polling: true }));
    }
  },

  appendMessage(msg) {
    if (!msg || msg.id === undefined || msg.id === null) return;
    const exists = this.data.messages.find(m => String(m.id) === String(msg.id));
    if (exists) return;

    this.setData({
      messages: [...this.data.messages, {...this.decorateChatMessage(msg), arriving:true}]
    }, () => {
      this.incoming(1);
    });
  },

  toggleFaces(){this.setData({showFaces:!this.data.showFaces,sharing:false,finding:false});},
  addFace(e){
    if (!this.data.sending) this.editText(this.data.inputText + e.currentTarget.dataset.face);
  },
  toggleFinder(){
    this.setData({finding:!this.data.finding,showFaces:false,sharing:false});
    if(this.data.finding)this.findRecords();
  },
  archiveDate(e){this.setData({archiveDay:e.detail.value});this.browseArchive();},
  albumToggle(){this.setData({gallery:!this.data.gallery});this.browseArchive();},
  localSearch(){this.setData({gallery:false,archiveDay:''});this.browseArchive();this.findRecords();},
  async browseArchive(e){
    const serial=this.archiveSerial=(this.archiveSerial||0)+1;
    const {gallery,archiveDay,archiveNext,conversationId}=this.data;
    const more=Boolean(e&&e.currentTarget&&e.currentTarget.dataset.more);
    if(!more)this.setData({archiveRows:[],archiveNext:''});
    this.setData({archiveError:'',archiveBusy:false});
    if(!archiveDay&&!gallery)return;
    const path='/chats/conversations/'+conversationId+'/archive?images='+gallery+
      (archiveDay?'&day='+encodeURIComponent(archiveDay):'')+(more?'&beforeId='+archiveNext:'');
    this.setData({archiveBusy:true});
    try{
      const [base,params]=path.split('/archive?');
      const res=await require('../../../../utils/notebook').archivePage(
        path=>getServices().http.request({path,method:'GET',authRequired:true}),
        base,params,archiveDay,gallery,more?archiveNext:'',this.legacy);
      if(serial!==this.archiveSerial)return;
      this.legacy=!!res.legacy;
      const rows=res.items.map(m=>this.decorateChatMessage(m));
      this.setData({archiveRows:this.data.archiveRows.concat(rows),archiveNext:res.nextBeforeId||''});
    }catch(err){if(serial===this.archiveSerial)this.setData({archiveError:err.message||'暂时无法查找'});}
    finally{if(serial===this.archiveSerial)this.setData({archiveBusy:false});}
  },
  recordInput(e){this.setData({recordQuery:e.detail.value});this.findRecords();},
  recordType(e){this.setData({kind:Number(e.detail.value)});this.findRecords();},
  findRecords(){
    const {recordQuery,kind,messages,memberNames,peerName}=this.data;
    const q=recordQuery.trim().toLowerCase();
    const type=['','TEXT','IMAGE','POSTCARD','POST_CARD'][kind];
    const hits=[];
    for(let i=messages.length-1;i>=0;i--){
      const m=messages[i];
      if(type && m.messageType!==type)continue;
      const name=m.isSelf?'我':memberNames[m.senderId]||peerName||'校园同学';
      const text=m.isPostcard?'[明信片] '+m.postcardSpotName+' '+m.postcardBlessing:
        m.isPostCard?'[印记] '+m.cardTitle:m.messageType==='IMAGE'?'[图片]':m.text||'';
      const at=text.toLowerCase().indexOf(q);
      if(at<0 && !name.toLowerCase().includes(q))continue;
      const start=Math.max(0,at-12);
      hits.push({id:m.id,name,time:m.timeText,text:(start?'…':'')+text.slice(start,start+70)});
    }
    this.setData({hits});
  },
  async findOlder(){await this.loadOlderHistory();if(!this.hidden)this.findRecords();},
  jumpRecord(e){
    const id=e.currentTarget.dataset.id;
    this.away=true;
    this.setData({finding:false,scrollIntoView:'',highlight:''},()=>{
      this.setData({scrollIntoView:'msg-'+id,highlight:id});
    });
  },
  saveDraft(value){
    if(!this.drafts)return;
    const storage='draft.'+this.draftKey;
    if(value)this.drafts[this.draftKey]=value;
    else delete this.drafts[this.draftKey];
    try{if(value)wx.setStorageSync(storage,value);else wx.removeStorageSync(storage);}catch(_){}
  },
  updateComposer(inputText, quote = this.data.quote) {
    this.setData({ inputText, quote, messageLength: messageLength(inputText, quote) });
  },

  editText(value) {
    this.updateComposer(value);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveDraft(this.data.inputText), 450);
  },

  onInput(e) {
    this.editText(e.detail.value);
  },

  // 输入行高随内容增长：默认一行、最多三行；超过三行高度固定，由 textarea 自身内部滚动查看上下文。
  // lineCount 由 textarea 按实际渲染宽度计算，自动换行与手动换行都算，比按字数估算准确。
  onInputLineChange(e) {
    const detail = e && e.detail ? e.detail : {};
    const rawLineCount = Math.max(1, Number(detail.lineCount) || 1);
    const lineCount = Math.min(3, rawLineCount);
    const inputHeight = 32 + lineCount * 40;
    if (inputHeight !== this.data.inputHeight) {
      this.setData({ inputHeight });
    }
  },

  // 统一发送出口：先落一条本地占位消息显示「发送中」，再优先 WebSocket 实时发送，
  // 未连接时退回 HTTP 兜底；ACK / 服务端消息 / HTTP 返回都会把同一条占位消息改成「已送达」。
  dispatchSend(input) {
    const { ws, http } = getServices();
    const localKey = `local-${Date.now()}-${++this.pendingSeq}`;
    // localKey 标识一次界面尝试，clientMessageId 标识跨传输方式的同一条消息。
    const clientMessageId = input.clientMessageId || `${localKey}-${Math.random().toString(36).slice(2)}`;
    const payload = { ...input, clientMessageId };
    this.pendingPayloads[localKey] = payload;
    this.insertPendingMessage(localKey, payload);
    // 8 秒还没收到回执就标记失败，避免出现永远「发送中」的气泡。
    this.pendingTimers[localKey] = setTimeout(() => {
      this.failPendingByLocalKey(localKey, '发送超时，请重试');
    }, 8000);

    const requestId = ws && typeof ws.sendChatMessage === 'function'
      ? ws.sendChatMessage(Object.assign({ conversationId: this.data.conversationId }, payload))
      : '';
    if (requestId) {
      this.pendingByRequest[requestId] = localKey;
      return Promise.resolve(true);
    }
    return http.request({
      path: `/chats/conversations/${this.data.conversationId}/messages`,
      method: 'POST',
      data: payload
    }).then((message) => {
      this.settlePendingByLocalKey(localKey, message);
      return true;
    }).catch((err) => {
      this.failPendingByLocalKey(localKey, (err && err.message) || '发送失败，请重试');
      return false;
    });
  },

  insertPendingMessage(localKey, payload) {
    const local = {
      id: localKey,
      localKey,
      conversationId: this.data.conversationId,
      senderId: this.data.myId,
      messageType: stringValue(payload.messageType || 'TEXT').toUpperCase(),
      content: stringValue(payload.content || ''),
      refPostId: stringValue(payload.refPostId || ''),
      createdAt: formatNowForChat(),
      sendState: 'sending'
    };
    this.setData({ messages: [...this.data.messages, this.decorateChatMessage(local)] }, () => {
      this.scrollToBottom();
    });
  },

  matchPendingByMessage(data) {
    if (!data) return '';
    const senderId = stringValue(data.senderId || '');
    if (this.data.myId && senderId !== String(this.data.myId)) return '';
    const messageType = stringValue(data.messageType || data.message_type || 'TEXT').toUpperCase();
    const content = stringValue(data.content);
    const refPostId = stringValue(data.refPostId);
    const keys = Object.keys(this.pendingPayloads);
    for (const localKey of keys) {
      const payload = this.pendingPayloads[localKey];
      if (stringValue(payload.messageType || 'TEXT').toUpperCase() !== messageType) continue;
      if (stringValue(payload.content || '') !== content) continue;
      if (stringValue(payload.refPostId || '') !== refPostId) continue;
      return localKey;
    }
    return '';
  },

  settlePending(requestId, data) {
    const localKey = this.pendingByRequest[requestId];
    if (!localKey) return;
    this.settlePendingByLocalKey(localKey, data);
  },

  settlePendingByLocalKey(localKey, data) {
    if (!this.pendingPayloads[localKey] || !data || data.id === undefined || data.id === null) return;
    if (this.pendingTimers[localKey]) {
      clearTimeout(this.pendingTimers[localKey]);
      delete this.pendingTimers[localKey];
    }
    const serverMessage = this.decorateChatMessage(Object.assign({}, data, {
      localKey,
      sendState: 'sent'
    }));
    const messages = this.data.messages.map(msg => (msg.localKey === localKey ? serverMessage : msg));
    const exists = messages.some(msg => String(msg.id) === String(data.id) && msg.localKey !== localKey);
    const nextMessages = exists ? messages.filter(msg => msg.localKey !== localKey) : messages;
    this.clearPending(localKey);
    this.setData({ messages: nextMessages }, () => {
      this.scrollToBottom();
      this.markAsRead();
    });
  },

  clearPending(localKey) {
    Object.keys(this.pendingByRequest).forEach((requestId) => {
      if (this.pendingByRequest[requestId] === localKey) delete this.pendingByRequest[requestId];
    });
    delete this.pendingPayloads[localKey];
  },

  failPending(requestId, tip) {
    const localKey = this.pendingByRequest[requestId];
    if (!localKey) return;
    this.failPendingByLocalKey(localKey, tip);
  },

  failPendingByLocalKey(localKey, tip) {
    if (!this.pendingPayloads[localKey]) return;
    if (this.pendingTimers[localKey]) {
      clearTimeout(this.pendingTimers[localKey]);
      delete this.pendingTimers[localKey];
    }
    const messages = this.data.messages.map(msg => (
      msg.localKey === localKey ? Object.assign({}, msg, { sendState: 'failed', failedTip: stringValue(tip) }) : msg
    ));
    this.setData({ messages });
  },

  onRetrySend(e) {
    const localKey = stringValue((e.currentTarget && e.currentTarget.dataset) ? e.currentTarget.dataset.localKey : '');
    const payload = this.pendingPayloads[localKey];
    if (!localKey || !payload) return;
    const messages = this.data.messages.filter(msg => msg.localKey !== localKey);
    this.setData({ messages });
    this.clearPending(localKey);
    return this.dispatchSend(payload);
  },

  onRetryMessage(e) {
    return this.onRetrySend(e);
  },

  textActions(event) {
    const message=this.data.messages[event.currentTarget.dataset.index];
    if(!message || !message.text)return;
    const canReply=!this.data.readOnly && !['sending','failed'].includes(message.sendState);
    wx.showActionSheet({itemList:canReply?['复制文字','引用回复']:['复制文字'],success:({tapIndex})=>{
      if(tapIndex===0)return wx.setClipboardData({data:message.text});
      if(tapIndex===1 && canReply){
        const chars=Array.from(message.text.replace(/\s+/g,' ').trim());
        this.updateComposer(this.data.inputText, chars.slice(0, 100).join('') + (chars.length > 100 ? '…' : ''));
      }
    }});
  },
  cancelQuote() { this.updateComposer(this.data.inputText, ''); },
  async onSend() {
    const typed=this.data.inputText.trim();
    if(!typed||this.data.sending)return;
    const content = messageContent(typed, this.data.quote);
    if (Array.from(content).length > MESSAGE_LIMIT) {
      return wx.showToast({ title: '单条最多 ' + MESSAGE_LIMIT + ' 字，请分开发送', icon: 'none' });
    }

    this.setData({ sending: true });
    try {
      const ok = await this.dispatchSend({ messageType: 'TEXT', content });
      if (ok) {
        if(this.saveTimer)clearTimeout(this.saveTimer);this.saveDraft("");
        this.setData({ inputText: '', quote:'', messageLength: 0, inputHeight: 72,showFaces:false });
      }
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

  onSharePostCard(){
    this.setData({sharing:!this.data.sharing,showFaces:false,finding:false});
    if(this.data.sharing)this.listSharePosts();
  },
  async listSharePosts(e){
    if(this.data.shareBusy)return;
    const delta=Number(e && e.currentTarget.dataset.delta || 0);
    const page=delta?Math.max(1,this.data.sharePage+delta):1;
    this.setData({shareBusy:true,shareError:''});
    try{
      const res=await getServices().http.request({path:'/posts?page='+page+'&pageSize=10',method:'GET',authRequired:true});
      const posts=Array.isArray(res)?res:res.items||res.posts||[];
      const shareRows=posts.filter(p=>p.id).map(p=>({id:String(p.id),title:p.title||String(p.content||'校园印记').slice(0,36),author:p.author&&p.author.nickname||''}));
      this.setData({sharePage:page,shareRows,shareMore:Boolean(res.hasMore || page*10<res.total)});
    }catch(err){
      this.setData({shareError:err.message||'暂时无法加载印记'});
    }finally{this.setData({shareBusy:false});}
  },
  selectPost(e){
    const post=this.data.shareRows.find(p=>p.id===e.currentTarget.dataset.id);
    if(!post || this.data.sending || this.data.shareBusy)return;
    wx.showModal({title:'分享给'+(this.data.groupName||this.data.peerName||'当前会话'),content:post.title,
      success:res=>{if(res.confirm){this.setData({sharing:false});this.sendPostCard(post.id);}}});
  },
  shareById() {
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') return;
    wx.showModal({
      title: '分享印记到聊天',
      editable: true,
      placeholderText: '输入要分享的印记 ID',
      success: (res) => {
        if (res.confirm && res.content) {this.setData({sharing:false});this.sendPostCard(res.content);}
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
    require('../../../../services/cloud-images').preview({ current: url, urls: [url] });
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
    return require('../../../../services/cloud-images').resolve(url).then(saveImageToAlbum).then(() => {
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

  trackScroll(e){
    const {scrollTop,scrollHeight}=e.detail;
    if(!this.viewport && !this.measuring && this.createSelectorQuery){
      this.measuring=true;
      this.createSelectorQuery().select('.message-list').boundingClientRect(box=>{
        this.measuring=false;
        this.viewport=box&&box.height;
        if(this.viewport)this.trackScroll(e);
      }).exec();
    }
    if(!this.viewport)return;
    this.away=scrollHeight-scrollTop-this.viewport>60;
    if(!this.away && this.data.newBelow)this.jumpLatest();
  },
  jumpLatest(){
    this.away=false;
    this.setData({newBelow:0,scrollIntoView:''},()=>{
      this.scrollToBottom();
      this.markAsRead();
    });
  },
  incoming(count){
    if(this.hidden)return;
    if(this.away||this.data.finding){
      if(count)this.setData({newBelow:this.data.newBelow+count});
      return;
    }
    this.scrollToBottom();
    this.markAsRead();
  },
  markAsRead() {
    if (this.hidden||this.away||this.data.finding) return;
    const msgs = this.data.messages;
    // 本地占位消息还没有服务端 ID，不能作为已读游标上报。
    const realMessages = msgs.filter(msg => isRealMessageId(msg.id));
    if (realMessages.length === 0) return;
    const lastMsg = realMessages[realMessages.length - 1];
    const { ws, http, unread } = getServices();
    const conversationId = this.data.conversationId;
    const lastReadMessageId = String(lastMsg.id);
    if (ws.getStatus().state !== 'polling') {
      ws.sendRead({ conversationId, lastReadMessageId });
      return;
    }
    if (this.httpReadId && compareMessageIds(lastReadMessageId, this.httpReadId) <= 0) return;
    this.httpReadId = lastReadMessageId;
    http.request({
      path: `/chats/conversations/${conversationId}/messages`,
      method: 'PUT',
      data: { lastReadMessageId }
    }).then(() => {
      if (unread && ws.getStatus().state === 'polling') {
        unread.refresh().catch(() => {}); // 刷新失败时由下一轮全局轮询恢复
      }
    }, () => {
      // 下轮重试失败的已读上报，不覆盖更新的游标。
      if (this.httpReadId === lastReadMessageId) this.httpReadId = '';
    });
  },

  onPhotoReady(e) {
    const msgs = this.data.messages;
    if (!this.hidden && msgs.length && String(e.currentTarget.dataset.message) === String(msgs[msgs.length-1].id)) {
      clearTimeout(this.photoTimer);
      this.photoTimer = setTimeout(() => {
        if (!this.hidden&&!this.away&&!this.data.finding) this.setData({scrollIntoView:'chat-end'});
      }, 220);
    }
  },

  scrollToBottom() {
    this.away=false;
    if(this.data.newBelow)this.setData({newBelow:0});
    const msgs = this.data.messages;
    if (msgs.length === 0) return;
    const lastId = `msg-${msgs[msgs.length - 1].id}`;
    this.setData({ scrollIntoView: lastId });
  }
});
