// 郑凯柔 · 第三周聊天室明信片气泡的回归测试：
// 解析 POSTCARD content、预览大图、保存相册、查看风物墙、会话列表摘要。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

function loadPage(path, services, wx = {}) {
  const source = readFileSync(join(__dirname, '..', path), 'utf8');
  let page;
  const images = { exports: {} };
  runInNewContext(readFileSync(join(__dirname, '..', 'services/cloud-images.js'), 'utf8'), { module: images, wx });
  runInNewContext(source, {
    require: (name) => name.endsWith('/cloud-images') ? images.exports : { getServices: () => services },
    Page: (definition) => { page = definition; },
    setTimeout: () => {},
    wx: {
      showToast() {},
      showLoading() {},
      hideLoading() {},
      previewImage() {},
      downloadFile() {},
      saveImageToPhotosAlbum() {},
      navigateTo() {},
      ...wx
    }
  });
  page.setData = (patch, callback) => {
    Object.assign(page.data, patch);
    if (callback) callback();
  };
  return page;
}

const 明信片内容 = JSON.stringify({
  postcardId: '88',
  spotId: '3',
  spotName: '杜鹃山落羽杉',
  campus: 'YUEHAI',
  imageUrl: '/api/files/images/photo.jpg',
  blessingText: '一起去看红杉',
  stampLabel: '杉红',
  sentDate: '2026-12-08'
});

function 建立聊天服务(overrides = {}) {
  return {
    auth: { getUser: () => ({ id: '4' }), isAuthenticated: () => true },
    http: {
      request: async () => ({
        items: [{
          id: '103',
          conversationId: '1',
          senderId: '2',
          messageType: 'POSTCARD',
          content: 明信片内容,
          createdAt: '2026-12-08 14:30:00'
        }]
      })
    },
    ws: {
      getStatus: () => ({ state: 'connected' }),
      onStatus: () => {},
      onMessage: () => {},
      connect() {},
      sendRead() {}
    },
    scenery: {
      getApiBaseUrl: () => 'http://localhost:8080/api',
      resolveAssetUrl: (url, base) => `${String(base || '').replace(/\/api$/, '')}${url}`
    },
    router: { openScenerySpot: () => {} },
    ...overrides
  };
}

async function 建立聊天页(services, wx = {}) {
  const page = loadPage('modules/chat/pages/room/index.js', services, wx);
  await page.onLoad({ id: '1' });
  return page;
}

test('聊天室解析明信片内容并补全渲染字段', async () => {
  const page = await 建立聊天页(建立聊天服务());
  assert.equal(page.data.messages.length, 1);
  const message = page.data.messages[0];
  assert.equal(message.isPostcard, true);
  assert.equal(message.postcardId, '88');
  assert.equal(message.postcardSpotId, '3');
  assert.equal(message.postcardSpotName, '杜鹃山落羽杉');
  assert.equal(message.postcardCampusLabel, '粤海校区');
  assert.equal(message.postcardBlessing, '一起去看红杉');
  assert.equal(message.postcardStampLabel, '杉红');
  assert.equal(message.postcardSentDate, '2026-12-08');
  assert.equal(message.postcardImageUrl, 'http://localhost:8080/api/files/images/photo.jpg');
});

test('点击明信片图片可全屏预览', async () => {
  let previewed = null;
  const page = await 建立聊天页(建立聊天服务(), {
    previewImage(options) { previewed = options; }
  });
  page.onPreviewImage({ currentTarget: { dataset: { url: page.data.messages[0].postcardImageUrl } } });
  assert.deepEqual(Array.from(previewed.urls), ['http://localhost:8080/api/files/images/photo.jpg']);
  assert.equal(previewed.current, 'http://localhost:8080/api/files/images/photo.jpg');
});

test('保存明信片会先下载网络图再写入相册', async () => {
  const saved = [];
  const services = 建立聊天服务();
  const page = await 建立聊天页(services, {
    downloadFile(options) {
      options.success({ statusCode: 200, tempFilePath: '/tmp/postcard.png' });
    },
    saveImageToPhotosAlbum(options) {
      saved.push(options.filePath);
      options.success();
    }
  });
  await page.onSavePostcard({ currentTarget: { dataset: { url: 'http://localhost:8080/api/files/images/photo.jpg' } } });
  assert.deepEqual(saved, ['/tmp/postcard.png']);
});

test('点击风物墙链接通过路由打开对应点位', async () => {
  const opened = [];
  const services = 建立聊天服务({
    router: { openScenerySpot: (spotId) => opened.push(spotId) }
  });
  const page = await 建立聊天页(services);
  page.onOpenScenerySpot({ currentTarget: { dataset: { spotId: '3' } } });
  assert.deepEqual(opened, ['3']);
});

test('会话列表把明信片摘要显示为友好文字', async () => {
  const services = {
    auth: { isAuthenticated: () => true },
    http: {
      request: async () => ({
        items: [{ id: '1', type: 'DIRECT', lastMessage: { messageType: 'POSTCARD', content: 明信片内容 } }]
      })
    },
    ws: { getStatus: () => ({ state: 'connected' }), onStatus: () => {}, onMessage: () => {}, connect() {} },
    unread: { getState: () => ({ chatUnread: 0, notificationUnread: 0 }) }
  };
  const page = loadPage('modules/chat/pages/inbox/index.js', services);
  page.setData({ activeTab: 'conversations', authenticated: true });
  await page.loadActiveList();
  assert.equal(page.data.conversations[0].lastMessage, '[明信片] 「杜鹃山落羽杉」校园实拍明信片');
});
