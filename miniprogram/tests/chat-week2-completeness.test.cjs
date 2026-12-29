// 郑凯柔 · 第二周「消息」模块补齐的回归测试：
// 聊天室（文字/图片/印记卡）、发起群聊、群设置、消息 Tab 通知分类与跳转、好友页完善。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

function loadPage(path, services, wx = {}) {
  const source = readFileSync(join(__dirname, '..', path), 'utf8');
  let page;
  runInNewContext(source, {
    require: () => ({ getServices: () => services }),
    Page: definition => { page = definition; },
    setTimeout: () => {},
    wx: {
      showToast() {},
      showLoading() {},
      hideLoading() {},
      showModal(options) { if (options && options.success) options.success({ confirm: true, content: options._content }); },
      redirectTo() {},
      navigateTo() {},
      navigateBack() {},
      ...wx
    }
  });
  page.setData = (patch, callback) => {
    Object.assign(page.data, patch);
    if (callback) callback();
  };
  return page;
}

function chatRoomServices(overrides = {}) {
  const frames = [];
  const requests = [];
  const services = {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    ws: {
      getStatus: () => ({ state: 'connected' }),
      onStatus: () => {},
      onMessage: () => {},
      connect() {},
      sendRead() {},
      sendChatMessage: (payload) => { frames.push(payload); return 'send-1'; }
    },
    http: {
      uploadImage: async () => '/uploads/chat/pic.png',
      request: async (options) => {
        requests.push(options);
        if (options.method === 'POST') {
          return { id: '900', conversationId: '7', senderId: '4', messageType: 'TEXT', content: '你好' };
        }
        return { items: [] };
      }
    },
    router: { openDetail: () => {} }
  };
  Object.assign(services, overrides);
  return { services, frames, requests };
}

test('聊天室文字消息优先走 WebSocket，不在本地重复插入', async () => {
  const { services, frames, requests } = chatRoomServices();
  const page = loadPage('modules/chat/pages/room/index.js', services);

  await page.onLoad({ id: '7', type: 'DIRECT', peerName: '小频' });
  assert.equal(page.data.peerName, '小频');
  assert.equal(page.data.isGroup, false);

  page.setData({ inputText: '你好' });
  await page.onSend();

  assert.equal(frames.length, 1);
  assert.equal(frames[0].messageType, 'TEXT');
  assert.equal(frames[0].conversationId, '7');
  assert.equal(requests.filter((r) => r.method === 'POST').length, 0);
  assert.equal(page.data.inputText, '');
});

test('聊天室 WebSocket 未连接时文字退回 HTTP 兜底并回填消息', async () => {
  const { services, frames, requests } = chatRoomServices();
  services.ws.sendChatMessage = () => ''; // 模拟未认证/未连接
  const page = loadPage('modules/chat/pages/room/index.js', services);

  await page.onLoad({ id: '7' });
  page.setData({ inputText: '你好' });
  await page.onSend();

  assert.equal(frames.length, 0);
  const posts = requests.filter((r) => r.method === 'POST');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].path, '/chats/conversations/7/messages');
  assert.equal(posts[0].data.messageType, 'TEXT');
  assert.deepEqual(Array.from(page.data.messages, (m) => m.id), ['900']);
});

test('聊天室发送图片：先上传再发送 IMAGE 消息', async () => {
  const { services, frames } = chatRoomServices();
  const page = loadPage('modules/chat/pages/room/index.js', services, {
    chooseMedia: ({ success }) => success({ tempFiles: [{ tempFilePath: 'tmp.png' }] })
  });

  await page.onLoad({ id: '7' });
  await page.onSendImage();

  assert.equal(frames.length, 1);
  assert.equal(frames[0].messageType, 'IMAGE');
  assert.equal(frames[0].content, '/uploads/chat/pic.png');
});

test('聊天室印记卡片与群聊信息：渲染字段与群设置入口', async () => {
  const { services } = chatRoomServices();
  const page = loadPage('modules/chat/pages/room/index.js', services);
  await page.onLoad({ id: '88', type: 'GROUP', name: '%E5%A4%8D%E4%B9%A0%E5%B0%8F%E7%BB%84', ownerId: '4' });

  assert.equal(page.data.isGroup, true);
  assert.equal(page.data.groupName, '复习小组'); // URL 编码已解码
  assert.equal(page.data.ownerId, '4');

  page.appendMessage({
    id: '901', conversationId: '88', senderId: '3', messageType: 'POST_CARD',
    cardAvailable: true, postCard: { id: '12', title: '深秋晚霞', imageUrl: '/uploads/posts/a.jpg' }
  });
  const card = page.data.messages.find((m) => m.id === '901');
  assert.equal(card.isPostCard, true);
  assert.equal(card.cardTitle, '深秋晚霞');
  assert.equal(card.cardPostId, '12');
  assert.equal(card.cardImage, '/uploads/posts/a.jpg');
  assert.equal(card.isSelf, false);
});

test('发起群聊：勾选好友后以 GROUP 建群并跳转聊天室', async () => {
  const requests = [];
  const navigated = [];
  const services = {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    http: {
      request: async (options) => {
        requests.push(options);
        if (options.path === '/friends?page=1&pageSize=50') {
          return { items: [{ id: '3', nickname: '小频' }, { id: '5', nickname: '小明' }] };
        }
        if (options.method === 'POST') return { id: '88' };
        return {};
      }
    },
    router: { openChatRoom: () => {} }
  };
  const page = loadPage('modules/chat/pages/group-create/index.js', services, {
    redirectTo({ url }) { navigated.push(url); }
  });

  await page.onLoad();
  assert.equal(page.data.friends.length, 2);

  page.toggleFriend({ currentTarget: { dataset: { id: '3' } } });
  assert.equal(page.data.selectedIds.length, 1);
  assert.equal(page.data.selectedIds[0], '3');

  page.setData({ groupName: '复习小组' });
  await page.onSubmit();

  const post = requests.find((r) => r.method === 'POST');
  assert.equal(post.data.type, 'GROUP');
  assert.equal(post.data.name, '复习小组');
  assert.equal(post.data.memberIds.length, 1);
  assert.equal(post.data.memberIds[0], '3');
  assert.match(navigated[0], /\/modules\/chat\/pages\/room\/index\?id=88&type=GROUP/);
});

test('群设置：名册归一化、改名、邀人、移出与退群路径正确', async () => {
  const calls = [];
  const services = {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    http: {
      request: async (options) => {
        calls.push({ path: options.path, method: options.method, data: options.data });
        if (options.path === '/chats/conversations/88/members' && options.method === 'GET') {
          return { items: [
            { user: { id: '4', nickname: '我' }, role: 'OWNER', active: true },
            { user: { id: '3', nickname: '小频' }, role: 'MEMBER', active: true }
          ] };
        }
        if (options.path === '/friends?page=1&pageSize=50') {
          return { items: [{ id: '5', nickname: '小明' }] };
        }
        return {};
      }
    },
    router: { openChat: () => {} }
  };
  const page = loadPage('modules/chat/pages/settings/index.js', services);

  await page.onLoad({ id: '88', name: '复习小组', ownerId: '4' });
  assert.equal(page.data.isOwner, true);
  assert.equal(page.data.members.length, 2);
  assert.equal(page.data.members[0].canKick, false); // 自己不可被移出
  assert.equal(page.data.members[1].canKick, true);
  assert.deepEqual(Array.from(page.data.candidates, (c) => c.id), ['5']);

  await page.renameGroup('新群名');
  assert.equal(calls.find((c) => c.method === 'PATCH').data.name, '新群名');

  page.toggleCandidate({ currentTarget: { dataset: { id: '5' } } });
  await page.onInvite();
  const invite = calls.find((c) => c.method === 'POST');
  assert.equal(invite.data.userIds.length, 1);
  assert.equal(invite.data.userIds[0], '5');

  await page.kickMember('3');
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/chats/conversations/88/members/3'));

  await page.leaveGroup();
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/chats/conversations/88/members'));
});

test('消息 Tab 站内通知：分类切换带上 category 且点击可跳转', async () => {
  const requests = [];
  const navigated = [];
  const services = {
    auth: { isAuthenticated: () => true },
    ws: { getStatus: () => ({ state: 'connected' }), onStatus: () => {}, onMessage: () => {}, connect() {} },
    unread: {
      subscribe: () => {}, getState: () => ({ chatUnread: 0, notificationUnread: 0 }),
      refresh: async () => {}, syncTabBarBadge() {}, markAllNotificationsRead: async () => {}
    },
    http: {
      request: async (options) => {
        requests.push(options.path);
        return { items: [{ id: '18', type: 'FOLLOW', category: 'RELATION', content: '有用户关注了你', targetType: 'USER', targetId: '3', isRead: false }] };
      }
    },
    router: { openDetail: (id) => navigated.push('post:' + id), openUserProfile: (id) => navigated.push('user:' + id), openCapsules: () => navigated.push('capsules'), ROUTES: { CHAT: '/chat' } }
  };
  const page = loadPage('modules/chat/pages/inbox/index.js', services);

  page.setData({ activeTab: 'notifications', authenticated: true });
  await page.onSwitchNotificationCategory({ currentTarget: { dataset: { value: 'RELATION' } } });

  assert.ok(requests.some((p) => p.includes('category=RELATION')));
  assert.equal(page.data.notifications[0].targetType, 'USER');
  assert.equal(page.data.notifications[0].targetId, '3');

  page.onTapNotification({ currentTarget: { dataset: { item: page.data.notifications[0] } } });
  assert.deepEqual(navigated, ['user:3']);
});

test('好友页：申请列表显示申请者昵称，好友列表可解除与发起私讯', async () => {
  const calls = [];
  const services = {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    http: {
      request: async (options) => {
        calls.push({ path: options.path, method: options.method });
        if (options.path.startsWith('/friends/requests')) {
          return { items: [{ id: '12', senderId: '2', senderName:'小光', message: '一起学习吧' }] };
        }
        if (options.path === '/users/2/profile') return { nickname: '小光' };
        if (options.path === '/friends?page=1&pageSize=50') return { items: [{ id: '3', nickname: '小频' }] };
        return {};
      }
    },
    router: { openChatRoom: () => {} }
  };
  const page = loadPage('pages/friends/index.js', services);

  page.setData({ activeTab: 'requests' });
  await page.loadData();
  assert.equal(page.data.requestsList[0].senderName, '小光');
  assert.equal(calls.some(c=>c.path==='/users/2/profile'),false);

  page.setData({ activeTab: 'friends' });
  await page.loadData();
  await page.removeFriend({ currentTarget: { dataset: { id: '3' } } });
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/friends/3'));
});

test('好友页粉丝：已关注仅显示状态，取关只在关注页', async () => {
  const calls = [];
  const services = {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    http: {
      request: async (options) => {
        calls.push({ path: options.path, method: options.method });
        if (options.path === '/users/4/followers?page=1&pageSize=50') {
          return { items: [{ id: '3', nickname: '小频', followed:true }, { id: '5', nickname: '小明', followed:false }], total: 2 };
        }
        if (options.path.startsWith('/users/4/following?')) {
          return { items: [{ id: '3', nickname: '小频' }], total: 1 };
        }
        return {};
      }
    },
    router: { openChatRoom: () => {} }
  };
  const page = loadPage('pages/friends/index.js', services);

  page.setData({ activeTab: 'followers' });
  await page.loadData();
  assert.equal(page.data.followersList[0].followed, true);
  assert.equal(page.data.followersList[1].followed, false);
  assert.ok(!calls.some((c) => c.path.startsWith('/users/4/following?')));

  // 粉丝页点「已关注」不应触发取关
  await page.toggleFollow({ currentTarget: { dataset: { id: '3', followed: true, source: 'followers' } } });
  assert.ok(!calls.some((c) => c.method === 'DELETE' && c.path === '/users/3/follow'));

  // 粉丝页点「关注」仍可关注
  await page.toggleFollow({ currentTarget: { dataset: { id: '5', followed: false, source: 'followers' } } });
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/users/5/follow'));

  // 关注页仍可取消关注
  page.setData({ activeTab: 'following' });
  await page.loadData();
  await page.toggleFollow({ currentTarget: { dataset: { id: '3', followed: true } } });
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.path === '/users/3/follow'));
});

test('两个通知入口加载第二页去重，点击单条刷新已读状态',async()=>{
  for(const path of ['pages/notifications/index.js','modules/chat/pages/inbox/index.js']){
    const read=[]
    const services={auth:{isAuthenticated:()=>true},http:{request:async({path})=>{
      const ids=path.includes('page=2')?['1','2']:['1']
      return {items:ids.map(id=>({id,isRead:false})),total:21}
    }},unread:{markNotificationRead:async id=>read.push(id)}}
    const p=loadPage(path,services)
    if(p.loadActiveList){
      p.data.activeTab='notifications'
      await p.loadActiveList()
      await p.loadMoreNotifications()
    }else{
      await p.loadNotifications()
      await p.loadMore()
    }
    assert.equal(p.data.notifications.length,2)
    p.onTapNotification({currentTarget:{dataset:{item:p.data.notifications[1]}}})
    await new Promise(resolve=>setImmediate(resolve))
    assert.deepEqual(read,['2'])
    assert.equal(p.data.notifications[0].isRead,false)
    assert.equal(p.data.notifications[1].isRead,true)
  }
})
test('单条通知重复点击合并，退出账号后迟到的响应不改角标',async()=>{
  const {createUnreadService}=require('../services/unread')
  const tasks=[]
  const unread=createUnreadService({auth:{isAuthenticated:()=>true},http:{request:({path})=>new Promise(resolve=>tasks.push({path,resolve}))}})
  const one=unread.markNotificationRead('42')
  assert.equal(one,unread.markNotificationRead('42'))
  assert.equal(tasks[0].path,'/notifications/42/read')
  tasks[0].resolve({unreadCount:2});await one
  assert.equal(unread.getState().notificationUnread,2)
  const two=unread.markNotificationRead('43')
  unread.reset();tasks[1].resolve({unreadCount:1});await two
  assert.equal(unread.getState().notificationUnread,0)
})

test('已读后迟到的轮询不会恢复旧红点',async()=>{
  const {createUnreadService}=require('../services/unread')
  let release
  const unread=createUnreadService({auth:{isAuthenticated:()=>true},http:{request:async({path})=>{
    if(path.endsWith('unread-count'))return new Promise(resolve=>release=resolve)
    if(path.endsWith('/read'))return {unreadCount:0}
    return {items:[],total:0}
  }}})
  const polling=unread.refresh()
  await unread.markNotificationRead('71')
  release({count:1})
  await polling
  assert.equal(unread.getState().notificationUnread,0)
})
