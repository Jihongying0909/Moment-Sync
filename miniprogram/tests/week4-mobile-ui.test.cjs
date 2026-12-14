// 第四周真机适配与关键页面 UI 优化回归测试（手册 4.2 节）
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function assertBalancedWxml(relPath) {
  const txt = read(relPath).replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  const re = /<(\/?)([a-zA-Z0-9_-]+)([^>]*)>/g;
  let m;
  while ((m = re.exec(txt))) {
    const [, closing, tag, attrs] = m;
    if (attrs.trim().endsWith('/')) continue;
    if (closing) {
      const top = stack.pop();
      assert.equal(top, tag, `${relPath}: expected </${top}> got </${tag}>`);
    } else {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], `${relPath}: unclosed tags ${stack.join(', ')}`);
}

test('profile page hides account settings when logged out, removes inline stats styles, and places logout at bottom', () => {
  assertBalancedWxml('pages/profile/index.wxml');
  const wxml = read('pages/profile/index.wxml');
  const wxss = read('pages/profile/index.wxss');

  // 未登录时必须隐藏编辑资料、修改密码、通知和好友入口
  assert.match(wxml, /<view\s+wx:if="{{authenticated}}"\s+class="settings-group">/);
  // 移除统计区域内联 style
  assert.doesNotMatch(wxml, /class="[^"]*stats-row[^"]*"[^>]*style=/);
  // 退出登录放到页面底部（位于 agent-entry 之后）
  const agentIdx = wxml.indexOf('class="paper agent-entry"');
  const logoutIdx = wxml.indexOf('bindtap="onLogout"');
  assert.ok(agentIdx > 0 && logoutIdx > agentIdx, 'logout button must be placed at the bottom after agent-entry');
  // 保留风物集章册、记忆馆和拾光助手入口
  assert.match(wxml, /bindtap="onOpenSceneryAlbum"/);
  assert.match(wxml, /bindtap="onOpenTimeline"/);
  assert.match(wxml, /bindtap="onOpenAgentChat"/);
  // 长昵称防溢出
  assert.match(wxss, /\.nickname[\s\S]*text-overflow:\s*ellipsis/);
});

test('chat room adapts keyboard, safe-area bottom padding, real/fallback avatar, and warm paper status bar', () => {
  assertBalancedWxml('modules/chat/pages/room/index.wxml');
  const wxml = read('modules/chat/pages/room/index.wxml');
  const wxss = read('modules/chat/pages/room/index.wxss');

  // 移除不存在的 /assets/default-avatar.png 硬编码，改用头像 + 首字兜底
  assert.doesNotMatch(wxml, /\/assets\/default-avatar\.png/);
  assert.match(wxml, /class="avatar avatar-fallback"/);
  // 键盘与底部安全区适配
  assert.match(wxml, /adjust-position="{{true}}"/);
  assert.match(wxml, /bindkeyboardheightchange="onKeyboardHeightChange"/);
  assert.match(wxss, /padding:\s*14rpx 16rpx calc\(14rpx \+ env\(safe-area-inset-bottom\)\)/);
  // 长文本/卡片防溢出
  assert.match(wxss, /overflow-wrap:\s*anywhere/);
  assert.match(wxss, /\.chat-name[\s\S]*text-overflow:\s*ellipsis/);
  // 状态栏不再使用刺眼亮橙色 #ff9800
  assert.doesNotMatch(wxss, /#ff9800/i);
});

test('chat room JS decorates sender avatar fallback, handles keyboard height changes, and surfaces send error', async () => {
  const source = read('modules/chat/pages/room/index.js');
  let page;
  let loginTriggered = 0;
  vm.runInNewContext(source, {
    require: () => ({
      getServices: () => ({
        auth: {
          getUser: () => ({ id: '10', nickname: '阿鸣', avatarUrl: '/uploads/me.jpg' }),
          requireLogin: () => { loginTriggered += 1; }
        },
        scenery: {
          getApiBaseUrl: () => 'https://demo.tcloudbase.com/api',
          resolveAssetUrl: (u, base) => (u.startsWith('/') ? `${base.replace(/\/api$/, '')}${u}` : u)
        },
        ws: {
          getStatus: () => ({ state: 'polling' }),
          onStatus: () => () => {},
          onMessage: () => () => {},
          connect() {},
          sendRead() {},
          sendChatMessage: () => ''
        },
        http: {
          async request(opts) {
            if (opts.method === 'POST') throw new Error('网络繁忙');
            return {
              items: [
                { id: '201', senderId: '10', messageType: 'TEXT', content: '你好', createdAt: '2026-12-14 18:00:00' },
                { id: '202', senderId: '20', senderNickname: '小丽', messageType: 'TEXT', content: '哈喽', createdAt: '2026-12-14 18:01:00' }
              ]
            };
          }
        }
      })
    }),
    Page: (def) => { page = def; },
    wx: { showToast() {}, showLoading() {}, hideLoading() {} }
  });
  page.setData = (patch, cb) => { Object.assign(page.data, patch); if (cb) cb(); };

  await page.onLoad({ id: '99', name: encodeURIComponent('小丽') });
  assert.equal(page.data.messages[0].avatarUrl, 'https://demo.tcloudbase.com/uploads/me.jpg');
  assert.equal(page.data.messages[0].avatarInitial, '阿');
  assert.equal(page.data.messages[1].avatarUrl, '');
  assert.equal(page.data.messages[1].avatarInitial, '小');

  page.onKeyboardHeightChange({ detail: { height: 280 } });
  assert.equal(page.data.keyboardHeight, 280);
  page.onKeyboardHeightChange({ detail: { height: 0 } });
  assert.equal(page.data.keyboardHeight, 0);

  page.setData({ inputText: '测试发送失败提示' });
  await page.onSend();
  assert.equal(page.data.sendError, '网络繁忙');

  page.setData({ status: 'authenticationRequired' });
  page.onTapStatusAction();
  assert.equal(loginTriggered, 1);
});

test('global notebook, login page, and inbox include safe-area bottom spacing and overflow protection', () => {
  assertBalancedWxml('pages/login/index.wxml');
  assertBalancedWxml('modules/chat/pages/inbox/index.wxml');

  const appWxss = read('app.wxss');
  const loginWxml = read('pages/login/index.wxml');
  const inboxWxss = read('modules/chat/pages/inbox/index.wxss');

  assert.match(appWxss, /env\(safe-area-inset-bottom\)/);
  assert.match(loginWxml, /cursor-spacing="28"/);
  assert.match(inboxWxss, /\.msg-title[\s\S]*text-overflow:\s*ellipsis/);
  assert.match(inboxWxss, /\.unread-badge[\s\S]*flex-shrink:\s*0/);
});
