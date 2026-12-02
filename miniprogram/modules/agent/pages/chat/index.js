const agentClient = require('../../services/client');

const QUICK_PROMPTS = [
  '帮我把本月摄影印记整理成故事集草稿',
  '推荐和我同频的校园同学',
  '找找我在图书馆写下的记录',
  '回顾我最近心情最好的印记'
];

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
        content: '你好，我是「拾光助手」。你可以用自然语言检索个人与公开校园记忆、生成故事集草稿或发现同频同学。所有创建与关注操作都会先请你确认。',
        posts: [],
        similarUsers: [],
        storyDraft: null,
        fallbackMode: false
      }
    ],
    inputText: '',
    sending: false,
    error: ''
  },

  onLoad(options) {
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
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    const nextMessages = this.data.messages.concat([userMsg]);
    this.setData({
      messages: nextMessages,
      inputText: '',
      sending: true,
      error: ''
    });

    return agentClient.chat(text, history)
      .then((res) => {
        const assistantMsg = {
          id: nextMsgId(),
          role: 'assistant',
          content: res.reply,
          intent: res.intent,
          fallbackMode: res.fallbackMode,
          posts: res.posts,
          similarUsers: res.similarUsers,
          storyDraft: res.storyDraft
        };
        this.setData({
          messages: this.data.messages.concat([assistantMsg])
        });
      })
      .catch((err) => {
        this.setData({
          error: (err && err.message) || '拾光助手暂时繁忙，请稍后再试'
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
