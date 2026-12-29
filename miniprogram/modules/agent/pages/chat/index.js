const agentClient = require('../../services/client');

const QUICK_PROMPTS = [
  '本月深大粤海校区哪里最出片？',
  '丽湖校区当季有什么校园风物？',
  '帮我把本月摄影印记整理成故事集草稿',
  '推荐和我同频的校园同学',
  '找找我在图书馆写下的记录'
];

function isScenerySeasonQuery(text) {
  return /出片|风物|赏花|集章|落羽杉|蓝花楹|三角梅|异木棉|粤海|丽湖|当季/.test(String(text || ''));
}

function parseCampusAndMonth(text) {
  const campus = /丽湖/.test(text) ? 'LIHU' : 'YUEHAI';
  const monthMatch = String(text || '').match(/(1[0-2]|[1-9])\s*月/);
  const month = monthMatch ? Number(monthMatch[1]) : (new Date().getMonth() + 1);
  return { campus, month };
}

let messageSeq = 0;
function nextMsgId() {
  messageSeq += 1;
  return `msg_${Date.now()}_${messageSeq}`;
}

Page({
  data: {
    quickPrompts: QUICK_PROMPTS,
    messages: [
      {
        id: 'welcome',
        role: 'assistant',
        content: '你好，我是小拾，你的拾光助手。你可以问我深大当季哪里最出片，也可以检索校园记忆、生成故事集草稿或发现同频同学。所有创建与关注操作都会先请你确认。',
        posts: [],
        similarUsers: [],
        scenerySpots: [],
        storyDraft: null,
        fallbackMode: false
      }
    ],
    inputText: '',
    sending: false,
    error: ''
  },

  clearChat(){
    if(this.data.sending)return;
    wx.showModal({title:'清空本机对话',content:'清除当前账号在这台设备上的小拾对话？',success:r=>{
      if(!r.confirm||this.data.sending)return;
      this.setData({messages:this.data.messages.slice(0,1),error:''});
      if(this.historyKey)wx.removeStorageSync(this.historyKey);
    }});
  },
  onShow() {
    try {
      const me = require('../../../../app').getServices().auth.getUser() || {}
      this.setData({ myPhoto: me.avatarUrl || '', myInitial: Array.from(me.nickname || me.username || '我')[0] })
    } catch (_) {
      this.setData({ myPhoto: '', myInitial: '我' })
    }
  },
  onLoad(options) {
    try{
      const id=require('../../../../app').getServices().auth.getUser().id;
      if(id){
        this.historyKey='pal.history.'+id;
        const old=wx.getStorageSync(this.historyKey);
        if(Array.isArray(old))this.setData({messages:this.data.messages.concat(old.slice(-40))});
      }
    }catch(_){}
    const preset = options && options.prompt ? decodeURIComponent(String(options.prompt)) : '';
    if (preset) {
      this.setData({ inputText: preset });
    }
  },

  onInput(event) {
    this.setData({
      inputText: (event.detail && event.detail.value) || '',
      error: ''
    });
  },

  onTapQuickPrompt(event) {
    const prompt = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.prompt;
    if (!prompt || this.data.sending) return;
    this.setData({ inputText: prompt });
    this.sendMessage(prompt);
  },

  onSend() {
    return this.sendMessage(this.data.inputText);
  },

  sendMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || this.data.sending) return Promise.resolve();

    const userMsg = {
      id: nextMsgId(),
      role: 'user',
      content: text
    };
    const history = this.data.messages
      .filter((m) => m.id !== 'welcome').slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    const nextMessages = this.data.messages.concat([userMsg]);
    this.setData({
      messages: nextMessages,
      inputText: '',
      sending: true,
      error: ''
    });

    const requestTask = isScenerySeasonQuery(text)
      ? agentClient.recommendSeasonSpots(Object.assign(parseCampusAndMonth(text), { question: text }))
        .then((sceneryRes) => ({
          reply: sceneryRes.reply,
          intent: 'SCENERY_RECOMMEND',
          fallbackMode: sceneryRes.source === 'FALLBACK',
          posts: [],
          similarUsers: [],
          scenerySpots: sceneryRes.spots || [],
          storyDraft: null
        }))
        .catch(() => agentClient.chat(text, history))
      : agentClient.chat(text, history);

    return requestTask
      .then((res) => {
        const assistantMsg = {
          id: nextMsgId(),
          role: 'assistant',
          content: res.reply,
          intent: res.intent,
          fallbackMode: res.fallbackMode,
          posts: res.posts || [],
          similarUsers: res.similarUsers || [],
          scenerySpots: res.scenerySpots || [],
          storyDraft: res.storyDraft || null
        };
        this.setData({
          messages: this.data.messages.concat([assistantMsg])
        });
        if(this.historyKey){
          try{wx.setStorageSync(this.historyKey,this.data.messages.slice(1).slice(-40).map(({id,role,content,fallbackMode})=>({id,role,content,fallbackMode})));}catch(_){}
        }
      })
      .catch((err) => {
        this.setData({
          messages:this.data.messages.slice(0,-1),inputText:this.data.inputText||text,error: (err && err.message) || '拾光助手暂时繁忙，请稍后再试'
        });
      })
      .finally(() => {
        this.setData({ sending: false });
      });
  },

  onOpenPost(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id;
    if (!id) return;
    Promise.resolve(agentClient.openPost(id)).catch(() => {});
  },

  onOpenUser(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.userid;
    if (!id) return;
    Promise.resolve(agentClient.openUserProfile(id)).catch(() => {});
  },

  onOpenScenerySpot(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.spotid;
    if (!id) return;
    Promise.resolve(agentClient.openScenerySpot(id)).catch(() => {});
  },

  onOpenSceneryPostcard(event) {
    const id = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.spotid;
    Promise.resolve(agentClient.openSceneryPostcard(id ? { spotId: id } : {})).catch(() => {});
  },

  onDraftTitleInput(event) {
    const msgId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.msgid;
    const value = (event.detail && event.detail.value) || '';
    const updated = this.data.messages.map((msg) => {
      if (msg.id !== msgId || !msg.storyDraft) return msg;
      return Object.assign({}, msg, {
        storyDraft: Object.assign({}, msg.storyDraft, { title: value })
      });
    });
    this.setData({ messages: updated });
  },

  // 严格安全闭环：只有用户显式点击「确认创建故事集」才真正调用 POST /api/stories
  onConfirmCreateStory(event) {
    const msgId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.msgid;
    const targetMsg = this.data.messages.find((m) => m.id === msgId);
    if (!targetMsg || !targetMsg.storyDraft || targetMsg.storyDraft.status !== 'draft') {
      return Promise.resolve();
    }

    const patchDraft = (patch) => {
      this.setData({
        messages: this.data.messages.map((m) => (
          m.id === msgId && m.storyDraft
            ? Object.assign({}, m, { storyDraft: Object.assign({}, m.storyDraft, patch) })
            : m
        ))
      });
    };

    patchDraft({ status: 'saving' });
    return agentClient.confirmCreateStory(targetMsg.storyDraft)
      .then((saved) => {
        patchDraft({ status: 'saved', savedStoryId: saved.id || '' });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '故事集创建成功', icon: 'success' });
        }
      })
      .catch((err) => {
        patchDraft({ status: 'draft' });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '创建故事集失败', icon: 'none' });
        }
      });
  },

  onOpenSavedStory(event) {
    const storyId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.storyid;
    if (!storyId) return;
    Promise.resolve(agentClient.openStoryDetail(storyId)).catch(() => {});
  },

  // 严格安全闭环：只有用户显式点击「确认关注」才调用 POST /api/users/{id}/follow
  onConfirmFollow(event) {
    const msgId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.msgid;
    const userId = event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.userid;
    if (!msgId || !userId) return Promise.resolve();

    const patchUser = (patch) => {
      this.setData({
        messages: this.data.messages.map((m) => {
          if (m.id !== msgId || !Array.isArray(m.similarUsers)) return m;
          return Object.assign({}, m, {
            similarUsers: m.similarUsers.map((u) => (
              u.userId === userId ? Object.assign({}, u, patch) : u
            ))
          });
        })
      });
    };

    patchUser({ followingBusy: true });
    return agentClient.confirmFollowUser(userId)
      .then(() => {
        patchUser({ followed: true, followingBusy: false });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: '关注成功', icon: 'success' });
        }
      })
      .catch((err) => {
        patchUser({ followingBusy: false });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: (err && err.message) || '关注失败', icon: 'none' });
        }
      });
  }
});
