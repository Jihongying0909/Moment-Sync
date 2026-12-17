const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const { createHttpClient } = require('../services/request');

function loadPage(path, services, wx = {}) {
  const source = readFileSync(join(__dirname, '..', path), 'utf8');
  let page;
  runInNewContext(source, {
    require: () => ({ getServices: () => services }),
    Page: definition => { page = definition; },
    setTimeout: () => {},
    wx: { showToast() {}, ...wx }
  });
  page.setData = (patch, callback) => {
    Object.assign(page.data, patch);
    if (callback) callback();
  };
  return page;
}

test('avatar upload blocks saving and only persists the remote URL after success',async()=>{
 let finish;let writes=0;let cached;
 const remote='https://example.test/api/files/images/avatar.png';
 const page=loadPage('pages/edit-profile/index.js',{http:{uploadImage(path,field,purpose){assert.equal(path,'wxfile://avatar');assert.equal(field,'file');assert.equal(purpose,'GENERAL');return new Promise(resolve=>finish=resolve)},async request({method,data}){if(method==='PUT'){writes++;assert.equal(data.avatarUrl,remote)}return {id:'9007199254740993',nickname:'同学',avatarUrl:remote}}},auth:{setUser(u){cached=u}}});
 page.setData({profileStatus:'ready',nickname:'同学',avatarUrl:'/old.png'});
 const upload=page.onChooseAvatar({detail:{avatarUrl:'wxfile://avatar'}});
 assert.equal(page.data.avatarUploading,true);await page.onSubmit();assert.equal(writes,0);
 finish(remote);await upload;assert.equal(page.data.avatarUrl,remote);assert.equal(page.data.avatarUploading,false);await page.onSubmit();assert.equal(writes,1);assert.equal(cached.avatarUrl,remote);
});
test('failed avatar upload preserves the previous saved avatar and can be retried',async()=>{
 let attempt=0;const page=loadPage('pages/edit-profile/index.js',{http:{async uploadImage(){if(++attempt===1)throw Error('网络异常');return '/api/files/images/new.png'}}});page.setData({profileStatus:'ready',avatarUrl:'/old.png'});
 await page.uploadAvatar('temp.png');assert.equal(page.data.avatarUrl,'/old.png');assert.equal(page.data.avatarUploading,false);assert.match(page.data.avatarError,/网络异常/);
 await page.retryAvatar();assert.equal(page.data.avatarUrl,'/api/files/images/new.png');assert.equal(page.data.avatarError,'');
});

test('registration reaches the public endpoint without a token', async () => {
  const auth = {
    getToken: () => '',
    requireLogin: () => assert.fail('registration requested login'),
    saveLogin: token => { savedToken = token; }
  };
  let savedToken;
  const requests = [];
  const http = createHttpClient({
    auth,
    wx: { request(options) {
      requests.push(options);
      options.success({ statusCode: 200, data: { code: 0, data: { token: 'test-token', user: {} } } });
    } }
  });
  const page = loadPage('pages/register/index.js', { http, auth });

  page.setData({ username: 'new-user', password: 'test-password', nickname: '新同学' });
  await page.onSubmit();

  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/auth\/register$/);
  assert.equal(requests[0].header.Authorization, undefined);
  assert.equal(savedToken, 'test-token');
});

test('profile cannot be saved after a failed load and retry preserves unedited fields', async () => {
  const original = { nickname: '原昵称', bio: '简介', avatarUrl: '/avatar.png', interests: [{ id: '9' }] };
  const updates = [];
  let rejectProfile = true;
  const page = loadPage('pages/edit-profile/index.js', {
    http: {
      async request({ path, method, data }) {
        if (method === 'PUT') {
          updates.push(structuredClone(data));
          return;
        }
        if (path === '/tags') return [];
        if (rejectProfile) throw new Error('network');
        return original;
      }
    },
    auth: { setUser() {} }
  });

  const loading = page.onLoad();
  page.setData({ nickname: '新昵称' });
  await page.onSubmit();
  await loading;
  await page.onSubmit();
  assert.equal(page.data.profileStatus, 'error');
  assert.deepEqual(updates, []);

  rejectProfile = false;
  await page.loadProfile();
  page.setData({ nickname: '新昵称' });
  await page.onSubmit();
  assert.deepEqual(updates, [{ nickname: '新昵称', bio: '简介', avatarUrl: '/avatar.png', tagIds: ['9'] }]);
});

test('only the most recent notification request is used after A → B → A', async () => {
  const requests = [];
  const toasts = [];
  const page = loadPage('pages/notifications/index.js', {
    http: {
      request: () => new Promise((resolve, reject) => { requests.push({ resolve, reject }); })
    }
  }, { showToast: toast => toasts.push(toast) });
  const select = val => page.switchTab({ currentTarget: { dataset: { val } } });

  const first = select('SYSTEM');
  const second = select('RELATION');
  const latest = select('SYSTEM');
  requests[2].resolve({ items: [{ id: 'new' }] });
  await latest;
  requests[0].resolve({ items: [{ id: 'old' }] });
  requests[1].reject(new Error('network'));
  await Promise.all([first, second]);

  assert.deepEqual(page.data.notifications, [{ id: 'new' }]);
  assert.deepEqual(toasts, []);
});

test('reconnect fetches all missed pages and merges live messages in BIGINT ID order', async () => {
  const initialId = 999999999999999980n;
  const id = offset => String(initialId + BigInt(offset));
  const messages = (start, count) => Array.from({ length: count }, (_, index) => ({ id: id(start - index) }));
  const reads = [];
  const paths = [];
  let onStatus;
  let onMessage;
  const page = loadPage('modules/chat/pages/room/index.js', {
    auth: { getUser: () => ({ id: '4' }) },
    ws: {
      getStatus: () => ({ state: 'connected' }),
      onStatus: listener => { onStatus = listener; },
      onMessage: listener => { onMessage = listener; },
      connect() {},
      sendRead: entry => reads.push(entry.lastReadMessageId)
    },
    http: {
      async request({ path }) {
        paths.push(path);
        if (paths.length === 1) return { items: messages(0, 20), hasMore: true, nextBeforeId: id(-19) };
        if (paths.length === 2) return { items: messages(25, 20), hasMore: true, nextBeforeId: id(6) };
        return { items: messages(5, 20), hasMore: true, nextBeforeId: id(-14) };
      }
    }
  });

  await page.onLoad({ id: '7' });
  onStatus({ state: 'reconnecting' });
  onStatus({ state: 'connected' });
  onMessage({ type: 'MESSAGE', data: { id: id(26), conversationId: '7' } });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(paths.length, 3);
  assert.match(paths[2], new RegExp(`&beforeId=${id(6)}$`));
  assert.deepEqual(Array.from(page.data.messages, message => message.id), messages(26, 46).reverse().map(message => message.id));
  assert.equal(page.data.scrollIntoView, `msg-${id(26)}`);
  assert.equal(reads.at(-1), id(26));
});
