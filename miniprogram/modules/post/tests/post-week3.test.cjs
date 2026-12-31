// 江可妮 Week3：印记发布风物联动 / 首次盖章庆祝 / 详情风物回链与转发的纯逻辑回归。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../services/week2-model');

function mount(relative, stubs = {}) {
  let definition;
  const context = {
    require: id => {
      const key = String(id);
      if (key.indexOf('client') !== -1) return stubs.api || {};
      if (key.indexOf('week2-model') !== -1) return model;
      return stubs.model || model;
    },
    Page: value => { definition = value; },
    wx: stubs.wx || { showToast() {}, setNavigationBarTitle() {}, navigateTo() {} },
    console,
    Promise,
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'), context);
  const instance = Object.assign({}, definition);
  instance.data = JSON.parse(JSON.stringify(definition.data || {}));
  instance.setData = patch => Object.assign(instance.data, patch);
  return instance;
}

test('validateDraft carries scenerySpotId and toPayload keeps BIGINT strings', () => {
  const draft = model.validateDraft({ title: '标题', content: '正文', scenerySpotId: '9007199254740993' });
  assert.equal(draft.scenerySpotId, '9007199254740993');
  assert.equal(model.toPayload(draft, []).scenerySpotId, '9007199254740993');
  const plain = model.validateDraft({ title: '标题', content: '正文' });
  assert.equal(plain.scenerySpotId, '');
  assert.equal(model.toPayload(plain, []).scenerySpotId, undefined);
  assert.throws(() => model.validateDraft({ title: '标题', content: '正文', scenerySpotId: '0' }), /风物点位 ID 无效/);
});

test('unlocked stamp accepts newlyUnlockedStamp and newlyUnlockedSpot naming', () => {
  const stamp = model.unlockedStampFromResult({ newlyUnlockedStamp: { spotId: '7', spotName: '杜鹃山落羽杉', stampLabel: '杉红' } });
  assert.deepEqual(stamp, { spotId: '7', spotName: '杜鹃山落羽杉', stampLabel: '杉红', stampedAt: '' });
  const alias = model.unlockedStampFromResult({ newlyUnlockedSpot: { spotId: '8', spotName: '荔湖', stamp_label: '湖绿' } });
  assert.equal(alias.spotId, '8');
  assert.equal(alias.stampLabel, '湖绿');
  assert.equal(model.unlockedStampFromResult({}), null);
});

test('normalizePost keeps scenery spot fields for detail back-link', () => {
  const post = model.normalizePost({ id: '5', title: '打卡', scenerySpotId: '12', scenerySpotName: '文科楼' });
  assert.equal(post.scenerySpotId, '12');
  assert.equal(post.scenerySpotName, '文科楼');
});

test('publish page prefills scenery options and shows first-unlock celebration', async () => {
  const created = { id: '99', newlyUnlockedStamp: { spotId: '3', spotName: '杜鹃山落羽杉', stampLabel: '杉红' } };
  let postedPayload = null;
  let homeCalls = 0;
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: () => Promise.resolve({
      totalCount: 1, unlockedCount: 0,
      items: [{ id: '3', name: '杜鹃山落羽杉', campus: 'YUEHAI' }]
    }),
    uploadMedia: () => Promise.resolve({ url: 'https://cdn.test/a.jpg' }),
    createPost: payload => { postedPayload = payload; return Promise.resolve(created); },
    openHome: () => { homeCalls += 1; }
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({ scenerySpotId: '3', scenerySpotName: '杜鹃山落羽杉', campusLocation: '杜鹃山' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.scenerySpotId, '3');
  assert.equal(page.data.campusLocation, '杜鹃山');
  assert.equal(page.data.spotOptions.length, 1);
  assert.equal(page.data.spotOptions[0].value, '3');
  assert.equal(page.data.spotIndex, 0);

  // picker 返回的是选中项索引（字符串），不是点位 ID。
  page.setData({ scenerySpotId: '', scenerySpotName: '' });
  page.onScenerySpotChange({ detail: { value: '0' } });
  assert.equal(page.data.scenerySpotId, '3');
  assert.equal(page.data.scenerySpotName, '杜鹃山落羽杉');

  page.setData({ title: '落日', content: '很美', media: [], status: 'idle' });
  page.onSubmit();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(postedPayload.scenerySpotId, '3');
  assert.equal(page.data.stampVisible, true);
  assert.equal(page.data.unlockedStamp.spotName, '杜鹃山落羽杉');
  // 发布成功提示改为顶部自定义提示条，不应再用原生 toast 盖住盖章弹窗。
  assert.equal(page.data.successToastVisible, true);
  // 盖章弹窗展示期间不提前返回首页；收下印章后必须真正返回，且只跳一次。
  assert.equal(homeCalls, 0);
  await page.onCloseStampModal();
  assert.equal(homeCalls, 1);
  assert.equal(page.data.stampVisible, false);
  await page.onCloseStampModal();
  assert.equal(homeCalls, 1);
});

test('stamp modal close returns locked capsule posts to capsules', async () => {
  const created = {
    id: '100', locked: true,
    newlyUnlockedStamp: { spotId: '5', spotName: '荔湖', stampLabel: '湖绿' }
  };
  let capsuleCalls = 0;
  let homeCalls = 0;
  const page = mount('pages/publish/index.js', {
    api: {
      loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
      loadCircles: () => Promise.resolve([]),
      listScenerySpots: () => Promise.resolve({ items: [] }),
      createPost: () => Promise.resolve(created),
      openCapsules: () => { capsuleCalls += 1; },
      openHome: () => { homeCalls += 1; }
    }
  });
  page._generation = 0;
  const futureUnlock = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  page.setData({
    title: '胶囊', content: '留给未来', isCapsule: true,
    eventDate: '2026-12-01', unlockAt: futureUnlock, status: 'idle'
  });
  await page.onSubmit();
  assert.equal(page.data.stampVisible, true);
  assert.equal(capsuleCalls, 0);
  assert.equal(homeCalls, 0);
  await page.onCloseStampModal();
  assert.equal(capsuleCalls, 1);
  assert.equal(homeCalls, 0);
});

test('event date cannot be in the future and capsule unlock cannot be today or past', () => {
  const now = Date.parse('2026-12-10T10:00:00');
  const base = { title: '标题', content: '正文' };
  // 模型层：今天可选，未来事件日期被拒。
  assert.equal(model.validateDraft(Object.assign({}, base, { eventDate: '2026-12-10', now })).eventDate, '2026-12-10');
  assert.throws(() => model.validateDraft(Object.assign({}, base, { eventDate: '2026-12-11', now })), /不能晚于今天/);
  // 模型层：胶囊开启必须晚于当前时刻，今天/过去被拒。
  assert.throws(
    () => model.validateDraft(Object.assign({}, base, { eventDate: '2026-12-01', unlockAt: '2026-12-10', now })),
    /晚于现在/
  );
  assert.equal(
    model.validateDraft(Object.assign({}, base, { eventDate: '2026-12-01', unlockAt: '2026-12-11', now })).unlockAt,
    '2026-12-11'
  );
  // 胶囊开启时事件日期必填：只填开启时间应被拦截。
  assert.throws(
    () => model.validateDraft(Object.assign({}, base, { unlockAt: '2026-12-11', now })),
    /时光胶囊需要先选择事件日期/
  );
  // 日期 picker 只给 yyyy-MM-dd，提交载荷须补齐为后端接受的 yyyy-MM-dd HH:mm:ss。
  assert.equal(
    model.toPayload({ unlockAt: '2026-12-11' }, []).unlockAt,
    '2026-12-11 00:00:00'
  );
  assert.equal(
    model.toPayload({ unlockAt: '2026-12-11 08:30' }, []).unlockAt,
    '2026-12-11 08:30:00'
  );
  assert.equal(
    model.toPayload({ unlockAt: '2026-12-11T08:30:00' }, []).unlockAt,
    '2026-12-11T08:30:00'
  );

  // 页面事件处理：即使 picker 被绕过，也拒绝越界值。
  const page = mount('pages/publish/index.js', {});
  page.setData({ maxEventDate: '2026-12-10', minUnlockDate: '2026-12-11' });
  page.onEventDateChange({ detail: { value: '2026-12-12' } });
  assert.equal(page.data.eventDate, '');
  page.onEventDateChange({ detail: { value: '2026-12-09' } });
  assert.equal(page.data.eventDate, '2026-12-09');
  page.onUnlockAtChange({ detail: { value: '2026-12-10' } });
  assert.equal(page.data.unlockAt, '');
  page.onUnlockAtChange({ detail: { value: '2026-12-12' } });
  assert.equal(page.data.unlockAt, '2026-12-12');
});

test('visibility picker maps option index to PUBLIC/CONNECTIONS/PRIVATE', () => {
  const page = mount('pages/publish/index.js', {});
  page.onVisibilityChange({ detail: { value: '0' } });
  assert.equal(page.data.visibility, 'PUBLIC');
  page.onVisibilityChange({ detail: { value: '1' } });
  assert.equal(page.data.visibility, 'CONNECTIONS');
  page.onVisibilityChange({ detail: { value: '2' } });
  assert.equal(page.data.visibility, 'PRIVATE');
  // 越界索引保持当前选中值不变，避免误回落为 PUBLIC。
  page.onVisibilityChange({ detail: { value: '9' } });
  assert.equal(page.data.visibility, 'PRIVATE');
});

test('publish success uses a top toast instead of the native centered toast', () => {
  const toastCalls = [];
  const page = mount('pages/publish/index.js', {
    wx: {
      showToast: opts => toastCalls.push(opts),
      setNavigationBarTitle() {},
      navigateTo() {}
    }
  });
  page.showSuccessToast();
  assert.equal(page.data.successToastVisible, true);
  // 不再使用固定在屏幕中央、会遮挡盖章弹窗的原生 toast。
  assert.equal(toastCalls.length, 0);
  // 卸载时清理定时器，避免页面销毁后仍触发 setData。
  page.data.status = 'success';
  page.onUnload();
  assert.equal(page.data.successToastVisible, true);
});

test('campus switch reloads spot options for the selected campus', async () => {
  const requested = [];
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: ({ campus }) => {
      requested.push(campus);
      return Promise.resolve({
        items: campus === 'LIHU'
          ? [{ id: '9', name: '丽湖湖畔', campus: 'LIHU' }]
          : [{ id: '3', name: '杜鹃山落羽杉', campus: 'YUEHAI' }]
      });
    },
    uploadMedia: () => Promise.resolve({ url: 'x' }),
    createPost: () => Promise.resolve({ id: '1' }),
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({});
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.sceneryCampus, 'YUEHAI');
  assert.equal(page.data.spotOptions[0].value, '3');

  page.onSceneryCampusChange({ currentTarget: { dataset: { campus: 'LIHU' } } });
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.sceneryCampus, 'LIHU');
  assert.deepEqual(requested, ['YUEHAI', 'LIHU']);
  assert.equal(page.data.spotOptions.length, 1);
  assert.equal(page.data.spotOptions[0].value, '9');
});

test('edit mode loads existing scenery spot and keeps it read-only', async () => {
  let updatedPayload = null;
  const api = {
    getPostV2: () => Promise.resolve({
      id: '88', title: '旧印记', content: '旧正文', scenerySpotId: '12', scenerySpotName: '文科楼',
      media: [], tags: []
    }),
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: () => Promise.resolve([{ id: '12', name: '文科楼', campus: 'YUEHAI' }]),
    updatePost: (id, payload) => { updatedPayload = payload; return Promise.resolve({ id: '88', scenerySpotId: '12' }); },
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({ id: '88' });
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.mode, 'edit');
  assert.equal(page.data.scenerySpotId, '12');
  assert.equal(page.data.scenerySpotName, '文科楼');

  page.onScenerySpotChange({ detail: { value: '3' } });
  page.onClearScenerySpot();
  assert.equal(page.data.scenerySpotId, '12');

  page.setData({ title: '改后的标题', content: '改后的正文', media: [], status: 'idle' });
  page.onSubmit();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(updatedPayload.scenerySpotId, '12');
});

test('detail page forwards a post with POST_CARD and refPostId', async () => {
  let sent = null;
  const api = {
    openScenerySpot: id => { sent = id; return Promise.resolve(true); },
    listShareConversations: () => Promise.resolve([
      { id: '11', title: '小光', type: 'DIRECT' },
      { id: '22', title: '同频群', type: 'GROUP' }
    ]),
    sharePostToConversation: (cid, pid) => { sent = { cid, pid }; return Promise.resolve({}); }
  };
  const page = mount('pages/detail/index.js', { api });
  page._generation = 0;
  page.postId = '77';
  page.setData({ post: { id: '77', scenerySpotId: '9', scenerySpotName: '荔湖' } });

  await page.onOpenScenerySpot();
  assert.equal(sent, '9');

  await page.onShareToChat();
  // 会话按「好友 / 圈子」分组，不预选收件人。
  assert.equal(page.data.shareConversations.length, 2);
  assert.equal(page.data.shareFriendOptions.length, 1);
  assert.equal(page.data.shareCircleOptions.length, 1);
  assert.equal(page.data.shareTab, 'FRIEND');
  assert.equal(page.data.shareSelectedId, '');

  // 切到「圈子」标签，清空选择。
  page.onShareTabChange({ currentTarget: { dataset: { tab: 'CIRCLE' } } });
  assert.equal(page.data.shareTab, 'CIRCLE');
  assert.equal(page.data.shareOptions[0].id, '22');
  assert.equal(page.data.shareSelectedId, '');

  // 下拉框按索引选中并发送。
  page.onShareConversationChange({ detail: { value: '1' } });
  await page.onConfirmShare();
  assert.deepEqual(sent, { cid: '22', pid: '77' });
  assert.equal(page.data.showShare, false);

  await page.sendPostCard('11');
  assert.deepEqual(sent, { cid: '22', pid: '77' });
});

test('share dialog keeps legacy conversations without type in the friend group', async () => {
  const api = {
    listShareConversations: () => Promise.resolve([{ id: '33', title: '老会话' }]),
    sharePostToConversation: () => Promise.resolve({})
  };
  const page = mount('pages/detail/index.js', { api });
  page._generation = 0;
  page.postId = '77';
  await page.onShareToChat();
  assert.equal(page.data.shareFriendOptions.length, 1);
  assert.equal(page.data.shareCircleOptions.length, 0);
  assert.equal(page.data.shareSelectedId, '');
});

function mountMediaPicker() {
  let definition;
  const events = [];
  const rects = [
    { left: 0, top: 0, right: 100, bottom: 100 },
    { left: 110, top: 0, right: 210, bottom: 100 },
    { left: 220, top: 0, right: 320, bottom: 100 }
  ];
  const chooseCalls = [];
  const wx = {
    vibrateShort() {},
    chooseMedia(options) {
      chooseCalls.push(options.count);
      const files = wx._selection || [{ tempFilePath: 'single.jpg', size: 1024 }];
      options.success({ tempFiles: files });
    },
    createSelectorQuery() {
      return {
        in() { return this; },
        selectAll() { return this; },
        boundingClientRect(callback) { callback(rects); return this; },
        exec() {}
      };
    }
  };
  const context = {
    require: id => (String(id).indexOf('week2-model') !== -1 ? model : {}),
    Component: value => { definition = value; },
    wx, console, Promise
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'components/media-picker/index.js'), 'utf8'), context);
  const instance = Object.assign({}, definition.methods);
  instance.data = JSON.parse(JSON.stringify(definition.data));
  Object.keys(definition.properties || {}).forEach(key => {
    if (instance.data[key] === undefined) instance.data[key] = definition.properties[key].value;
  });
  instance.setData = patch => Object.assign(instance.data, patch);
  instance.triggerEvent = (name, detail) => events.push({ name, detail });
  instance.data.multi = true;
  definition.observers['media, path'].call(instance, [
    { path: 'a.jpg', type: 'IMAGE' },
    { path: 'b.jpg', type: 'IMAGE' },
    { path: 'c.jpg', type: 'IMAGE' }
  ], '');
  return { instance, events, wx, chooseCalls };
}

test('media picker removes a photo with removedPath and reindexes the rest', () => {
  const { instance, events } = mountMediaPicker();
  instance.clear({ currentTarget: { dataset: { index: 1 } } });
  assert.equal(instance.data.items.length, 2);
  assert.deepEqual(instance.data.items.map(item => item.path), ['a.jpg', 'c.jpg']);
  assert.equal(events.length, 1);
  assert.equal(events[0].detail.removedPath, 'b.jpg');
  assert.deepEqual(events[0].detail.media.map(item => item.sortOrder), [0, 1]);
});

test('media picker reorders photos by long press drag and emits only once on release', () => {
  const { instance, events } = mountMediaPicker();
  instance.onTouchStart({ touches: [{ clientX: 50, clientY: 50 }] });
  instance.onLongPress({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(instance.data.draggingIndex, 0);
  instance.onTouchMove({ touches: [{ clientX: 150, clientY: 50 }] });
  assert.deepEqual(instance.data.items.map(item => item.path), ['b.jpg', 'a.jpg', 'c.jpg']);
  assert.equal(events.length, 0);
  instance.onTouchEnd();
  assert.equal(instance.data.draggingIndex, -1);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].detail.media.map(item => item.path), ['b.jpg', 'a.jpg', 'c.jpg']);
  assert.deepEqual(events[0].detail.media.map(item => item.sortOrder), [0, 1, 2]);
  instance.preview({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(events.length, 1);
});

test('media picker exposes only long press ordering, not arrow buttons', () => {
  const { instance } = mountMediaPicker();
  assert.equal(instance.moveUp, undefined);
  assert.equal(instance.moveDown, undefined);
  assert.equal(typeof instance.onLongPress, 'function');
  assert.equal(typeof instance.clear, 'function');
});

test('media picker selects several images in one choose call', () => {
  const { instance, events, wx, chooseCalls } = mountMediaPicker();
  wx._selection = [
    { tempFilePath: 'd.jpg', size: 1024 },
    { tempFilePath: 'e.jpg', size: 2048 }
  ];
  instance.choose();
  assert.equal(chooseCalls[0], 6);
  assert.deepEqual(instance.data.items.map(item => item.path), ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg']);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].detail.media.map(item => item.sortOrder), [0, 1, 2, 3, 4]);
});

test('media picker rejects a selection above the nine item limit', () => {
  const { instance, events, wx } = mountMediaPicker();
  wx._selection = Array.from({ length: 7 }, (_, i) => ({ tempFilePath: `x${i}.jpg`, size: 1024 }));
  instance.choose();
  assert.equal(events.length, 1);
  assert.match(events[0].detail.message, /最多只能选9张/);
  assert.equal(instance.data.items.length, 3);
});

test('video size limit matches backend 50MB (not 100MB)', () => {
  assert.equal(model.LIMITS.videoMb, 50);
  const { instance, events, wx } = mountMediaPicker();
  assert.equal(instance.data.videoSizeMb, 50);
  wx._selection = [
    { tempFilePath: 'big.mp4', mediaType: 'video', size: 51 * 1024 * 1024 }
  ];
  instance.choose();
  assert.equal(events.length, 1);
  assert.match(events[0].detail.message, /视频不能超过 50MB/);
  assert.equal(instance.data.items.length, 3);
});

test('home resonance keeps the strip and shows empty hint when loading fails', async () => {
  const page = mount('pages/home/index.js', {
    api: {
      loadResonances: () => Promise.reject(new Error('offline')),
      listFeed: () => Promise.resolve({ items: [], total: 0, page: 1, hasMore: false })
    }
  });
  await page.loadResonances();
  assert.equal(page.data.resonanceLoaded, true);
  assert.equal(page.data.resonances.length, 0);
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'pages/home/index.wxml'), 'utf8');
  assert.match(wxml, /class="resonance-strip"/);
  assert.match(wxml, /wx:if="{{resonanceLoaded && !resonances.length}}"/);
  assert.match(wxml, /今天还没有同频的印记哦/);
  assert.doesNotMatch(wxml, /wx:if="{{resonances.length}}" class="resonance-strip"/);
});

test('home resonance marks loaded with real data and keeps items', async () => {
  const page = mount('pages/home/index.js', {
    api: {
      loadResonances: () => Promise.resolve([{ id: '1', title: '图书馆', kind: 'LOCATION', label: '图书馆', eventDay: '', count: 3 }]),
      listFeed: () => Promise.resolve({ items: [], total: 0, page: 1, hasMore: false })
    }
  });
  await page.loadResonances();
  assert.equal(page.data.resonanceLoaded, true);
  assert.equal(page.data.resonances.length, 1);
});

test('post card cover shows at most three images without stretching', () => {
  let definition;
  const context = { Component: value => { definition = value; }, Page() {}, wx: {}, console, Promise };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'components/post-card/index.js'), 'utf8'), context);
  const instance = Object.assign({}, definition.methods);
  instance.data = JSON.parse(JSON.stringify(definition.data || {}));
  instance.setData = patch => Object.assign(instance.data, patch);
  const derive = patch => definition.properties.post.observer.call(instance, patch);

  const covers = () => Array.prototype.slice.call(instance.data.coverImages);
  derive({ imageUrls: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'] });
  assert.equal(covers().length, 3);
  assert.equal(covers()[2], 'c.jpg');
  derive({ imageUrls: ['a.jpg', 'b.jpg'] });
  assert.equal(covers().length, 2);
  derive({ imageUrl: 'single.jpg' });
  assert.equal(covers().length, 1);
  assert.equal(covers()[0], 'single.jpg');
  derive({ media: [{ type: 'IMAGE', url: 'm1.jpg' }, { type: 'VIDEO', url: 'v.mp4' }, { type: 'IMAGE', url: 'm2.jpg' }] });
  assert.equal(covers().length, 2);
  assert.equal(covers()[1], 'm2.jpg');

  // 作者头像兜底：无头像用昵称首字，空昵称回落「光」；WXML 不调用 JS 方法。
  derive({ author: { nickname: '小光', avatarUrl: '' } });
  assert.equal(instance.data.avatarInitial, '小');
  derive({ author: { nickname: '', avatarUrl: 'avatar.png' } });
  assert.equal(instance.data.avatarInitial, '光');

  const wxml = fs.readFileSync(path.join(__dirname, '..', 'components/post-card/index.wxml'), 'utf8');
  assert.match(wxml, /wx:for="{{coverImages}}"/);
  assert.doesNotMatch(wxml, /src="{{post.imageUrl}}"/);
  assert.match(wxml, /post-avatar-img/);
  assert.match(wxml, /post-avatar-fallback/);
  const style = fs.readFileSync(path.join(__dirname, '..', 'style.wxss'), 'utf8');
  assert.match(style, /\.post-image\s*\{[^}]*flex:\s*0 0 216rpx[^}]*width:\s*216rpx[^}]*height:\s*168rpx/);
});

test('post card shows reaction/comment icons, two-line excerpt, reactionCount normalized', () => {
  const root = path.join(__dirname, '..');
  // 后端 reactionCount 必须在基础归一化里保留，首页 post-card 才能显示回响数。
  const postModel = require(path.join(root, 'services/post-model.js'));
  const post = postModel.normalizePost({ id: '9', title: 't', reactionCount: 12, commentCount: 3 });
  assert.equal(post.reactionCount, 12);
  assert.equal(post.commentCount, 3);
  const zero = postModel.normalizePost({ id: '10', title: 't', reaction_count: -1 });
  assert.equal(zero.reactionCount, 0);

  const wxml = fs.readFileSync(path.join(__dirname, '..', 'components/post-card/index.wxml'), 'utf8');
  assert.match(wxml, /post\.likeCount/);
  assert.equal(postModel.normalizePost({id:'9',title:'t',reactionCount:12,likeCount:2}).likeCount,2);
  assert.match(wxml, /post\.commentCount/);
  // 图标改为爱心（点赞=同频 RESONATE）与气泡（留言），均为图片且可点击。
  assert.match(wxml, /class="act-icon-img"/);
  assert.match(wxml, /data-action="like"[^>]*catchtap="onAct"/);
  assert.match(wxml, /data-action="comment"[^>]*catchtap="onAct"/);
  assert.match(wxml, /src="\{\{liked \? heartFilled : heartOutline\}\}"/);
  assert.match(wxml, /src="\{\{bubbleIcon\}\}"/);
  // 浅灰留言框：最多两条，无留言不渲染。
  assert.match(wxml, /wx:if="\{\{commentPreviews\.length\}\}" class="comment-peek"/);
  assert.match(wxml, /wx:for="\{\{commentPreviews\}\}"/);
  assert.doesNotMatch(wxml, /条评论/);
  const wxss = fs.readFileSync(path.join(__dirname, '..', 'components/post-card/index.wxss'), 'utf8');
  assert.match(wxss, /-webkit-line-clamp:\s*2/);
  assert.match(wxss, /\.comment-peek\s*\{[^}]*background:\s*#f2f2ec/);
});

test('post card previews latest two comments and toggles RESONATE like state', () => {
  const root = path.join(__dirname, '..');
  let definition;
  const context = { Component: value => { definition = value; }, Page() {}, wx: {}, console, Promise };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'components/post-card/index.js'), 'utf8'), context);
  const instance = Object.assign({}, definition.methods);
  instance.data = JSON.parse(JSON.stringify(definition.data || {}));
  instance.setData = patch => Object.assign(instance.data, patch);
  const events = [];
  instance.triggerEvent = (name, detail) => events.push({ name, detail });

  const post = {
    id: '12',
    author: { id: '9', nickname: '作者' },
    reactions: ['RESONATE', 'WARM'],
    commentPreviews: [
      { id: '1', author: { id: '9', nickname: '作者' }, content: '第一条' },
      { id: '2', author: { id: '3', nickname: '小频' }, content: '第二条' },
      { id: '3', author: { id: '4', nickname: '阿橙' }, content: '第三条' }
    ]
  };
  instance.data.post = post;
  definition.properties.post.observer.call(instance, post);
  assert.equal(instance.data.liked, true);
  assert.equal(instance.data.commentPreviews.length, 2);
  assert.equal(instance.data.commentPreviews[0].isAuthor, true);
  assert.equal(instance.data.commentPreviews[1].isAuthor, false);

  instance.onAct({ currentTarget: { dataset: { action: 'like' } } });
  instance.onAct({ currentTarget: { dataset: { action: 'comment' } } });
  assert.deepEqual(events.map(e => ({ name: e.name, id: e.detail.id, active: e.detail.active })), [
    { name: 'like', id: '12', active: true },
    { name: 'comment', id: '12', active: undefined }
  ]);

  // 无留言时不渲染留言框；未收藏时爱心为描边。
  definition.properties.post.observer.call(instance, { id: '13', author: {}, reactions: [] });
  assert.equal(instance.data.liked, false);
  assert.equal(instance.data.commentPreviews.length, 0);
});

// 回响按钮：active 状态必须由 JS 预计算，WXML 不能用 indexOf（模板不调用 JS 方法）。
test('reaction active state is precomputed in JS and toggles off on second tap', async () => {
  let toggles = [];
  const api = {
    getPostV2: () => Promise.resolve({
      id: '77', title: 't', content: 'c', author: { id: 'u1', nickname: 'n' },
      createdAt: '', reactions: ['WARM'], media: [], tags: []
    }),
    toggleReaction: (pid, type, active) => { toggles.push({ type, active }); return Promise.resolve({}); }
  };
  const page = mount('pages/detail/index.js', { api });
  page._generation = 0;
  page.postId = '77';
  await page.load();

  // 只有 WARM 点亮，其余三种白底。
  const activeOf = () => page.data.reactions.map(r => r.value + ':' + (r.active ? 'on' : 'off')).join(',');
  assert.equal(activeOf(), 'RESONATE:off,WARM:on,FUNNY:off,CHEER:off');

  await page.onReaction({ currentTarget: { dataset: { type: 'WARM' } } });
  assert.deepEqual(toggles[toggles.length - 1], { type: 'WARM', active: true });
  assert.equal(page.data.reactions.find(r => r.value === 'WARM').active, false);

  await page.onReaction({ currentTarget: { dataset: { type: 'RESONATE' } } });
  assert.deepEqual(toggles[toggles.length - 1], { type: 'RESONATE', active: false });
  assert.equal(page.data.reactions.find(r => r.value === 'RESONATE').active, true);
});

test('select dialogs stay native picker; detail hides visibility and reactions use boolean active', () => {
  const root = path.join(__dirname, '..', '..', '..');
  for (const page of [
    'modules/post/pages/publish/index.wxml',
    'modules/post/pages/detail/index.wxml',
    'modules/memory/pages/timeline/index.wxml',
    'modules/scenery/pages/postcard/index.wxml',
    'modules/search-comment/pages/search/index.wxml',
    'modules/social/pages/buddy-editor/index.wxml'
  ]) {
    const wxml = fs.readFileSync(path.join(root, page), 'utf8');
    assert.doesNotMatch(wxml, /<tap-picker/, page + ' should use native picker');
  }
  const detailWxml = fs.readFileSync(path.join(root, 'modules/post/pages/detail/index.wxml'), 'utf8');
  assert.doesNotMatch(detailWxml, /可见范围/);
  assert.doesNotMatch(detailWxml, /indexOf/);
  assert.match(detailWxml, /item\.active \? 'active'/);
  const wxss = fs.readFileSync(path.join(root, 'modules/post/pages/detail/index.wxss'), 'utf8');
  assert.match(wxss, /\.reaction::after\s*\{\s*border:\s*0;/);
  assert.match(wxss, /\.reaction\s*\{[^}]*background:\s*#ffffff/);
  assert.match(wxss, /\.reaction\.active\s*\{[^}]*background:\s*#f2e4ad/);
});

test('all picker display boxes use enlarged font and date bounds stay intact', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  // 6 类选择框显示字体统一为 30rpx（比最初大、比上一版 34rpx 小）。
  const checks = [
    ['modules/post/pages/publish/index.wxss', /\.picker-value\s*\{[^}]*font-size:\s*30rpx/],
    ['modules/post/pages/detail/index.wxss', /\.picker-value\s*\{[^}]*font-size:\s*30rpx/],
    ['modules/memory/pages/timeline/index.wxss', /\.date-chip\s*\{[^}]*font-size:\s*30rpx/],
    ['modules/search-comment/pages/search/index.wxss', /\.filter-value\s*\{[^}]*font-size:\s*30rpx/],
    ['modules/scenery/pages/postcard/index.wxss', /\.spot-picker-name\s*\{[^}]*font-size:\s*30rpx/],
    ['modules/social/pages/buddy-editor/index.wxss', /picker\s+\.field-input\s*\{[^}]*font-size:\s*30rpx/]
  ];
  for (const [file, re] of checks) {
    assert.match(read(file), re, file + ' picker font should be 30rpx');
  }

  // 日期边界不因字体改动回退：发布页 picker 仍带 end/start，onLoad 仍注入边界。
  const publishWxml = read('modules/post/pages/publish/index.wxml');
  assert.match(publishWxml, /mode="date"[^>]*end="\{\{maxEventDate\}\}"[^>]*onEventDateChange/);
  assert.match(publishWxml, /mode="date"[^>]*start="\{\{minUnlockDate\}\}"[^>]*onUnlockAtChange/);
});

test('home loads latest two comments per card, likes via RESONATE and opens detail at comments', async () => {
  const toggles = [];
  const navigated = [];
  const page = mount('pages/home/index.js', {
    api: {
      listFeed: () => Promise.resolve({ items: [], total: 0, page: 1, hasMore: false }),
      loadResonances: () => Promise.resolve([]),
      request: (path, method, data) => Promise.resolve({
        items: [
          { id: '101', author: { id: '9', nickname: '作者' }, content: '最新' },
          { id: '102', author: { id: '3', nickname: '小频' }, content: '次新' },
          { id: '103', author: {}, content: '更早' }
        ]
      }),
      toggleReaction: (id, type, active) => { toggles.push({ id, type, active }); return Promise.resolve({}); },
      openDetail: id => Promise.resolve(id)
    },
    wx: {
      navigateTo(options) { navigated.push(options.url); options.success(); },
      showToast() {}
    }
  });
  page._generation = 0;
  page.setData = patch => {
    Object.keys(patch).forEach(key => {
      const match = /^items\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) page.data.items[Number(match[1])][match[2]] = patch[key];
      else page.data[key] = patch[key];
    });
  };
  page.setData({
    items: [{ id: '12', reactions: [], commentCount: 3 }]
  });
  await page.loadCommentPreviews(page.data.items, page._generation);
  assert.equal(page.data.items[0].commentPreviews.length, 2);
  assert.equal(page.data.items[0].commentPreviews[0].content, '最新');

  await page.onLikePost({ detail: { id: '12', active: false } });
  assert.deepEqual(toggles[0], { id: '12', type: 'RESONATE', active: false });
  assert.equal(page.data.items[0].reactions[0], 'RESONATE');
  assert.equal(page.data.items[0].likeCount, 1);

  await page.onCommentPost({ detail: { id: '12' } });
  assert.ok(/id=12&focus=comments/.test(navigated[0]));

  const wxml = fs.readFileSync(path.join(__dirname, '..', 'pages/home/index.wxml'), 'utf8');
  assert.match(wxml, /bind:like="onLikePost"/);
  assert.match(wxml, /bind:comment="onCommentPost"/);
});

test('detail facts are two-column with bold body; search timeline reuses home post-card', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  // 详情页正文突出 + 详情项两列 grid。
  const detailWxss = read('modules/post/pages/detail/index.wxss');
  assert.match(detailWxss, /\.detail-paper \.post-content\s*\{[^}]*font-size:\s*30rpx/);
  assert.match(detailWxss, /grid-template-columns:\s*repeat\(2,/);
  const detailWxml = read('modules/post/pages/detail/index.wxml');
  assert.match(detailWxml, /class="fact-value"/);

  // 首页共振/tab/工具按钮统一 30rpx。
  const homeWxss = read('modules/post/pages/home/index.wxss');
  assert.match(homeWxss, /\.resonance-head\s*\{[^}]*font-size:\s*30rpx/);
  assert.match(homeWxss, /\.feed-tab\s*\{[^}]*font-size:\s*30rpx/);
  assert.match(homeWxss, /\.toolbar \.button\s*\{[^}]*font-size:\s*30rpx/);

  // 发布页标签/心情/地点 chips 与风物校区统一 30rpx。
  assert.match(read('components/picker.wxss'), /\.picker-chip\s*\{[^}]*font-size:\s*30rpx/);
  const publishWxss = read('modules/post/pages/publish/index.wxss');
  assert.match(publishWxss, /\.scenery-campus\s*\{[^}]*font-size:\s*30rpx/);
  assert.match(publishWxss, /\.polish-hint\s*\{[^}]*font-size:\s*30rpx/);

  // 搜索页时光索引复用首页 post-card 组件与三个事件。
  const searchWxml = read('modules/search-comment/pages/search/index.wxml');
  assert.match(searchWxml, /<post-card[^>]*bind:open="onOpenPost"/);
  assert.match(searchWxml, /bind:like="onLikePost"/);
  assert.match(searchWxml, /bind:comment="onCommentPost"/);
  assert.doesNotMatch(searchWxml, /height:\s*310rpx|class="post-image"/);
  const searchJson = read('modules/search-comment/pages/search/index.json');
  assert.match(searchJson, /post-card/);
  const searchJs = read('modules/search-comment/pages/search/index.js');
  assert.match(searchJs, /week2\.normalizePost/);
  assert.match(searchJs, /loadCommentPreviews/);
});

test('publish page loads circles and maps picker index to real circle id', async () => {
  let circlesCalled = 0;
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => { circlesCalled += 1; return Promise.resolve([
      { value: '1', label: '校园摄影圈' },
      { value: '2', label: '编程与软工圈' }
    ]); },
    listScenerySpots: () => Promise.resolve([])
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({});
  // 等待 loadConfig 的 Promise.all 链完成
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.equal(circlesCalled, 1, 'loadCircles must actually be called');
  // 第 0 项是「不加入圈子」，之后才是真实圈子
  assert.equal(page.data.circleOptions.length, 3);
  assert.equal(page.data.circleOptions[0].value, '');
  assert.equal(page.data.circleOptions[0].label, '不加入圈子');
  assert.equal(page.data.circleOptions[1].label, '校园摄影圈');

  // 选第 2 项（索引 2）→ circleId 必须是真实 ID '2'
  page.onCircleChange({ detail: { value: 2 } });
  assert.equal(page.data.circleId, '2');
  assert.equal(page.data.circleLabel, '编程与软工圈');
  assert.equal(page.data.circleIndex, 2);

  // 选回第 0 项 → 清空，可取消
  page.onCircleChange({ detail: { value: 0 } });
  assert.equal(page.data.circleId, '');
  assert.equal(page.data.circleLabel, '');
});

test('edit mode restores circle selection from saved circleId', async () => {
  const api = {
    getPostV2: () => Promise.resolve({
      id: '88', title: '旧印记', content: '正文', circleId: '2', media: [], tags: []
    }),
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([
      { value: '1', label: '校园摄影圈' },
      { value: '2', label: '编程与软工圈' }
    ]),
    listScenerySpots: () => Promise.resolve([])
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({ id: '88' });
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.equal(page.data.circleId, '2');
  // 选项异步加载晚于回填时，circleIndex 仍要反查到索引 2
  assert.equal(page.data.circleIndex, 2);
  assert.equal(page.data.circleLabel, '编程与软工圈');
});

test('spot-detail check-in passes scenerySpotId and campus through publish to POST /api/posts', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const root = path.join(__dirname, '..', '..', '..');
  const navigated = [];
  const router = {
    openPublish: query => {
      const pairs = Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
      const url = `/modules/post/pages/publish/index?${pairs.join('&')}`;
      navigated.push(url);
      return Promise.resolve(url);
    }
  };
  let spotDef;
  vm.runInNewContext(
    fs.readFileSync(path.join(root, 'modules/scenery/pages/spot-detail/index.js'), 'utf8'),
    { require: () => ({ getServices: () => ({ router }) }), Page: def => { spotDef = def; }, wx: {}, console, Promise }
  );
  const spotPage = Object.assign({}, spotDef, {
    data: { spot: { id: '13', name: '荔湖', campus: 'LIHU' } },
    setData(patch) { Object.assign(this.data, patch); }
  });
  await spotPage.onCheckInPublish();
  assert.match(navigated[0], /scenerySpotId=13/);
  assert.match(navigated[0], /sceneryCampus=LIHU/);

  // 模拟开发者工具 / 部分运行环境：onLoad 拿到的仍是 encodeURIComponent 后的值。
  const options = {};
  navigated[0].split('?')[1].split('&').forEach(pair => {
    const [k, v] = pair.split('=');
    options[k] = v;
  });
  assert.equal(options.scenerySpotName, encodeURIComponent('荔湖'));
  assert.equal(options.campusLocation, encodeURIComponent('荔湖'));

  let postedPayload = null;
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: ({ campus }) => Promise.resolve({
      items: campus === 'LIHU'
        ? [{ id: '13', name: '荔湖', campus: 'LIHU' }]
        : [{ id: '1', name: '文山湖', campus: 'YUEHAI' }]
    }),
    createPost: payload => { postedPayload = payload; return Promise.resolve({ id: '99', newlyUnlockedStamp: { spotId: '13', spotName: '荔湖', stampLabel: '莲影' } }); },
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad(options);
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));

  assert.equal(page.data.scenerySpotId, '13');
  assert.equal(page.data.scenerySpotName, '荔湖');
  assert.equal(page.data.campusLocation, '荔湖');
  assert.equal(page.data.sceneryCampus, 'LIHU');
  assert.equal(page.data.spotIndex, 0);
  assert.equal(page.data.spotOptions[0].value, '13');

  page.setData({ title: '荔湖打卡', content: '今天很美' });
  page.onSubmit();
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(postedPayload.scenerySpotId, '13');
  assert.equal(postedPayload.campusLocation, '荔湖');
  assert.equal(page.data.unlockedStamp.spotId, '13');
});

test('publish page decodes encoded scenery query and keeps already decoded Chinese names', async () => {
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: () => Promise.resolve({
      items: [{ id: '13', name: '丽湖蓝花楹', campus: 'LIHU' }]
    })
  };
  const encoded = mount('pages/publish/index.js', { api });
  encoded._generation = 0;
  encoded.onLoad({
    scenerySpotId: '13',
    scenerySpotName: encodeURIComponent('丽湖蓝花楹'),
    sceneryCampus: 'LIHU',
    campusLocation: encodeURIComponent('丽湖蓝花楹')
  });
  await new Promise(r => setImmediate(r));
  assert.equal(encoded.data.scenerySpotName, '丽湖蓝花楹');
  assert.equal(encoded.data.campusLocation, '丽湖蓝花楹');

  const decoded = mount('pages/publish/index.js', { api });
  decoded._generation = 0;
  decoded.onLoad({
    scenerySpotId: '13',
    scenerySpotName: '丽湖蓝花楹',
    sceneryCampus: 'LIHU',
    campusLocation: '丽湖蓝花楹'
  });
  await new Promise(r => setImmediate(r));
  assert.equal(decoded.data.scenerySpotName, '丽湖蓝花楹');
  assert.equal(decoded.data.campusLocation, '丽湖蓝花楹');
});

test('publish scenery picker invites selection instead of looking like an unlink action', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'pages/publish/index.wxml'), 'utf8');
  assert.match(wxml, /选择风物点位/);
  assert.doesNotMatch(wxml, /不关联风物点位/);
  assert.match(wxml, /class="scenery-spot-picker/);
  assert.match(wxml, /不选则不关联/);
});

test('prefilled scenerySpotId survives legacy id-only entry and empty spot options', async () => {
  let postedPayload = null;
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: ({ campus }) => Promise.resolve({
      items: !campus
        ? [{ id: '1', name: '文山湖', campus: 'YUEHAI' }, { id: '13', name: '荔湖', campus: 'LIHU' }]
        : (campus === 'LIHU'
          ? [{ id: '13', name: '荔湖', campus: 'LIHU' }]
          : [{ id: '1', name: '文山湖', campus: 'YUEHAI' }])
    }),
    createPost: payload => { postedPayload = payload; return Promise.resolve({ id: '100' }); },
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  // 旧入口只传点位 ID，未传校区与名称
  page.onLoad({ scenerySpotId: '13' });
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(page.data.sceneryCampus, 'LIHU');
  assert.equal(page.data.scenerySpotName, '荔湖');
  // 反查到所属校区后，picker 只保留该校区点位，避免列表串校区
  assert.equal(page.data.spotOptions.length, 1);
  assert.equal(page.data.spotOptions[0].campus, 'LIHU');
  assert.equal(page.data.spotIndex, 0);
  assert.equal(page.data.scenerySpotId, '13');

  // 点位加载为空或 picker 回传无效索引时，不能清空已预填点位
  page.setData({ spotOptions: [], spotIndex: 0 });
  page.onScenerySpotChange({ detail: { value: '0' } });
  assert.equal(page.data.scenerySpotId, '13');
  page.setData({ title: '打卡', content: '正文' });
  page.onSubmit();
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(postedPayload.scenerySpotId, '13');
});

test('switching campus clears stale picker options until the new list arrives', async () => {
  const api = {
    listScenerySpots: async ({ campus }) => ({
      items: [campus === 'LIHU'
        ? { id: '13', name: '荔湖', campus }
        : { id: '1', name: '文山湖', campus }]
    })
  };
  const page = mount('pages/publish/index.js', { api });
  await page.loadSpotOptions();
  assert.equal(page.data.spotOptions[0].value, '1');

  const loading = page.onSceneryCampusChange({ currentTarget: { dataset: { campus: 'LIHU' } } });
  // 新列表返回前，旧选择器仍可能发出 change 事件。
  page.onScenerySpotChange({ detail: { value: '0' } });
  assert.equal(page.data.scenerySpotId, '');
  assert.equal(page.data.spotOptionsLoaded, false);
  assert.equal(page.data.spotOptions.length, 0);

  await loading;
  assert.equal(page.data.spotOptionsLoaded, true);
  page.onScenerySpotChange({ detail: { value: '0' } });
  assert.equal(page.data.scenerySpotId, '13');
  assert.equal(page.data.scenerySpotName, '荔湖');
});

test('clearing a legacy spot during lookup prevents a late campus and name restore', async () => {
  const yuehai = { id: '1', name: '文山湖', campus: 'YUEHAI' };
  const lihu = { id: '13', name: '荔湖', campus: 'LIHU' };
  let finishLookup;
  const api = {
    listScenerySpots: ({ campus }) => campus
      ? Promise.resolve({ items: [yuehai] })
      : new Promise(resolve => { finishLookup = resolve; })
  };
  const page = mount('pages/publish/index.js', { api });
  page.applySceneryOptions({ scenerySpotId: '13' });
  const loading = page.loadSpotOptions();
  await new Promise(resolve => setImmediate(resolve));
  page.onClearScenerySpot();
  finishLookup({ items: [yuehai, lihu] });
  await loading;

  assert.equal(page.data.scenerySpotId, '');
  assert.equal(page.data.scenerySpotName, '');
  assert.equal(page.data.sceneryCampus, 'YUEHAI');
  assert.equal(page.data.spotOptionsLoaded, true);
  assert.equal(page.data.spotOptions[0].value, '1');
});

test('campus change clears the automatic location in the picker and outgoing post', async () => {
  const page = mount('pages/publish/index.js', {
    api: { listScenerySpots: async () => [] }, model: require('../services/post-model')
  });
  page.data.locations = ['文山湖', '荔湖'];
  page.applySceneryOptions({ scenerySpotId: '1', scenerySpotName: '文山湖' });
  page.refreshOptionSelection();
  assert.equal(page.data.locationOptions[0].selected, true);
  await page.onSceneryCampusChange({ currentTarget: { dataset: { campus: 'LIHU' } } });
  const draft = model.validateDraft({ ...page.data, title: '标题', content: '正文' });
  assert.equal(model.toPayload(draft, []).campusLocation, undefined);
  assert.equal(page.data.locationOptions.some(option => option.selected), false);
  page.data.spotOptions = [{ value: '13', label: '荔湖', campus: 'LIHU' }];
  page.onScenerySpotChange({ detail: { value: 0 } });
  assert.equal(page.data.locationOptions[1].selected, true);
  page.onClearScenerySpot();
  assert.equal(page.data.locationOptions.some(option => option.selected), false);
});

test('explicit location survives a draft round trip and campus change even if it matches the old spot', async () => {
  let saved;
  const stubs = {
    api: { listScenerySpots: async () => [] }, model: require('../services/post-model'),
    wx: { setStorageSync: (_, value) => { saved = value; }, getStorageSync: () => saved }
  };
  const page = mount('pages/publish/index.js', stubs);
  page._draftKey = 'test:8';
  page.data.title = '校园一角';
  page.applySceneryOptions({ scenerySpotId: '1', scenerySpotName: '文山湖' });
  page.onLocationChange({ detail: { value: '文山湖' } });
  await page.saveDraft();
  const restored = mount('pages/publish/index.js', stubs);
  restored._draftKey = page._draftKey;
  restored.restoreDraft();
  assert.equal(restored.data.scenerySpotId, '1');
  await restored.onSceneryCampusChange({ currentTarget: { dataset: { campus: 'LIHU' } } });
  restored.data.spotOptions = [{ value: '13', label: '荔湖', campus: 'LIHU' }];
  restored.onScenerySpotChange({ detail: { value: 0 } });
  assert.equal(restored.data.campusLocation, '文山湖');
});

test('rapid campus switching keeps spot options bound to the latest campus', async () => {
  const resolvers = {};
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: ({ campus }) => new Promise(resolve => {
      const key = campus || 'ALL';
      (resolvers[key] = resolvers[key] || []).push(resolve);
    }),
    createPost: () => Promise.resolve({ id: '100' }),
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({});
  assert.equal(resolvers.YUEHAI.length, 1);
  const lihuPromise = page.onSceneryCampusChange({ currentTarget: { dataset: { campus: 'LIHU' } } });
  assert.equal(resolvers.LIHU.length, 1);
  // 新校区先返回
  resolvers.LIHU[0]({ items: [{ id: '13', name: '荔湖', campus: 'LIHU' }] });
  await lihuPromise;
  assert.equal(page.data.spotOptions.length, 1);
  assert.equal(page.data.spotOptions[0].campus, 'LIHU');
  // 旧校区晚返回，不得覆盖当前校区列表
  resolvers.YUEHAI[0]({ items: [{ id: '1', name: '文山湖', campus: 'YUEHAI' }] });
  await new Promise(r => setImmediate(r));
  assert.equal(page.data.sceneryCampus, 'LIHU');
  assert.equal(page.data.spotOptions.length, 1);
  assert.equal(page.data.spotOptions[0].campus, 'LIHU');
});

test('eventDate is optional for plain posts but required for capsule', () => {
  const base = {
    title: '标题', content: '正文',
    now: new Date('2026-12-23T10:00:00+08:00').getTime()
  };
  const plain = model.validateDraft(base);
  assert.equal(plain.eventDate, '');
  assert.equal(model.toPayload(plain, []).eventDate, undefined);
  assert.throws(
    () => model.validateDraft(Object.assign({}, base, { isCapsule: true, unlockAt: '' })),
    /请选择时光胶囊开启日期/
  );
  assert.throws(
    () => model.validateDraft(Object.assign({}, base, {
      isCapsule: true, unlockAt: '2026-12-24', eventDate: ''
    })),
    /时光胶囊需要先选择事件日期/
  );
  const capsule = model.validateDraft(Object.assign({}, base, {
    isCapsule: true, unlockAt: '2026-12-24', eventDate: '2026-12-20'
  }));
  assert.equal(capsule.unlockAt, '2026-12-24');
  assert.equal(capsule.eventDate, '2026-12-20');
});

test('switching scenery spot updates campusLocation, while manual location stays', () => {
  const page = mount('pages/publish/index.js', { model: require('../services/post-model') });
  // 首次从「文山湖荷影」风物详情进入：地点预填为该风物名。
  page.applySceneryOptions({
    scenerySpotId: '1', scenerySpotName: '文山湖荷影', sceneryCampus: 'YUEHAI', campusLocation: '文山湖荷影'
  });
  assert.equal(page.data.campusLocation, '文山湖荷影');
  page.data.spotOptions = [
    { value: '1', label: '文山湖荷影', campus: 'YUEHAI' },
    { value: '2', label: '至月岭荔枝林', campus: 'YUEHAI' }
  ];
  // picker 的 detail.value 是选项索引：再次发布时改选另一风物，
  // 地点必须同步为新风物，不能停在旧的「文山湖荷影」。
  page.onScenerySpotChange({ detail: { value: 0 } });
  assert.equal(page.data.scenerySpotId, '1');
  assert.equal(page.data.campusLocation, '文山湖荷影');
  page.onScenerySpotChange({ detail: { value: 1 } });
  assert.equal(page.data.scenerySpotId, '2');
  assert.equal(page.data.scenerySpotName, '至月岭荔枝林');
  assert.equal(page.data.campusLocation, '至月岭荔枝林');

  // 用户手动选择更具体的校园地点后，再换风物仍保留手填地址。
  page.onLocationChange({ detail: { value: '荔枝林小径' } });
  page.onScenerySpotChange({ detail: { value: 0 } });
  assert.equal(page.data.scenerySpotId, '1');
  assert.equal(page.data.campusLocation, '荔枝林小径');

  // 从风物详情重新进入，清除手动地点标记，地点重新跟随所选风物。
  page.applySceneryOptions({
    scenerySpotId: '2', scenerySpotName: '至月岭荔枝林', sceneryCampus: 'YUEHAI', campusLocation: '至月岭荔枝林'
  });
  page.onScenerySpotChange({ detail: { value: 0 } });
  assert.equal(page.data.campusLocation, '文山湖荷影');
});

test('home onShow refreshes feed and comment previews after reply or reaction', async () => {
  let feedCalls = 0;
  let comments = [{ id: '201', author: { id: '9', nickname: '作者' }, content: '刚回复的留言' }];
  let feed = () => ({
    items: [{ id: '12', title: '印记', reactions: [], reactionCount: 2, commentCount: 0 }],
    total: 1, page: 1, pageSize: 20, hasMore: false
  });
  const page = mount('pages/home/index.js', {
    api: {
      listFeed: () => { feedCalls += 1; return Promise.resolve(feed()); },
      loadResonances: () => Promise.resolve([]),
      request: () => Promise.resolve({ items: comments })
    },
    wx: { showToast() {} }
  });
  page.setData = patch => {
    Object.keys(patch).forEach(key => {
      const match = /^items\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) page.data.items[Number(match[1])][match[2]] = patch[key];
      else page.data[key] = patch[key];
    });
  };
  page.onLoad();
  await new Promise(r => setImmediate(r));
  assert.equal(feedCalls, 1);
  // 首次 onShow 紧随 onLoad，不重复拉取。
  page.onShow();
  assert.equal(feedCalls, 1);

  // 详情页回复、点赞后返回首页：数字、点亮态与浅灰留言框需立即同步。
  feed = () => ({
    items: [{ id: '12', title: '印记', reactions: ['FAVORITE', 'RESONATE'], reactionCount: 3, commentCount: 1 }],
    total: 1, page: 1, pageSize: 20, hasMore: false
  });
  await page.onShow();
  assert.equal(feedCalls, 2);
  assert.equal(page.data.items[0].reactionCount, 3);
  assert.deepEqual(page.data.items[0].reactions, ['FAVORITE', 'RESONATE']);
  assert.equal(page.data.items[0].commentPreviews[0].content, '刚回复的留言');

  // 留言被删除后浅灰留言框同步清空，不能残留旧预览。
  comments = [];
  await page.onShow();
  assert.equal(feedCalls, 3);
  assert.equal(page.data.items[0].commentPreviews.length, 0);
});

test('home onShow silent refresh keeps visible cards while loading and ignores stale pages', async () => {
  let resolveFeed;
  const api = {
    listFeed: () => new Promise(resolve => { resolveFeed = resolve; }),
    loadResonances: () => Promise.resolve([])
  };
  const page = mount('pages/home/index.js', { api });
  page.setData = patch => {
    Object.keys(patch).forEach(key => {
      const match = /^items\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) page.data.items[Number(match[1])][match[2]] = patch[key];
      else page.data[key] = patch[key];
    });
  };
  page._hasShown = true;
  page._generation = 0;
  page.data.items = [{ id: '12', title: '旧数据' }, { id: '13', title: '第二页' }];
  const pending = page.onShow();
  assert.equal(page.data.items.length, 2);
  assert.equal(page.data.items[0].title, '旧数据');
  resolveFeed({ items: [{ id: '12', title: '新数据' }], total: 2, page: 1, pageSize: 20, hasMore: true });
  await pending;
  assert.equal(page.data.items[0].title, '新数据');
  assert.equal(page.data.items[1].title, '第二页');
});

function mountHomeWithFeed(feed) {
  const calls = [];
  const api = {
    listFeed: query => {
      calls.push(query.page);
      return Promise.resolve(feed(query.page));
    },
    loadResonances: () => Promise.resolve([])
  };
  const page = mount('pages/home/index.js', { api });
  page.setData = patch => {
    Object.keys(patch).forEach(key => {
      const match = /^items\[(\d+)\]\.(\w+)$/.exec(key);
      if (match) page.data.items[Number(match[1])][match[2]] = patch[key];
      else page.data[key] = patch[key];
    });
  };
  return { page, calls };
}

test('home after reaching bottom does not duplicate pages when returning from detail', async () => {
  const makePage = (page, updated) => {
    const start = (page - 1) * 20 + 1;
    const items = [];
    for (let i = start; i < Math.min(start + 20, 46); i += 1) {
      items.push({ id: String(i), title: updated && i === 12 ? '刚回复过的印记' : '印记' + i });
    }
    return { items, total: 45, page, pageSize: 20, hasMore: page * 20 < 45 };
  };
  let updated = false;
  const { page, calls } = mountHomeWithFeed(p => makePage(p, updated));
  page.onLoad();
  await new Promise(r => setImmediate(r));
  assert.equal(page.data.items.length, 20);
  await page.onMore();
  await page.onMore();
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.page, 3);
  assert.equal(page.data.hasMore, false);

  // 详情页点赞/回复后返回，静默刷新只拉第 1 页，不能把 page 重置为 1。
  updated = true;
  page._hasShown = true;
  await page.onShow();
  assert.deepEqual(calls, [1, 2, 3, 1]);
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.page, 3);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.items[11].title, '刚回复过的印记');
  assert.equal(new Set(page.data.items.map(item => item.id)).size, 45);

  // 继续往下滑到底：已翻到底时不应再发请求，更不能重复拼接后续卡片。
  await page.onReachBottom();
  assert.deepEqual(calls, [1, 2, 3, 1]);
  assert.equal(page.data.items.length, 45);
});

test('home silent refresh keeps pagination when total grows and retries without losing pages', async () => {
  let total = 45;
  let failOnce = true;
  let failSilent = false;
  const makePage = (p, start) => {
    const first = start !== undefined ? start : Math.min((p - 1) * 20 + 1, total);
    const items = [];
    for (let i = first; i < Math.min(first + 20, total + 1); i += 1) {
      items.push({ id: String(i), title: '印记' + i });
    }
    return { items, total, page: p, pageSize: 20, hasMore: p * 20 < total };
  };
  const { page, calls } = mountHomeWithFeed(p => {
    if (p === 1 && failSilent) { failSilent = false; return Promise.reject(new Error('静默刷新失败')); }
    if (p === 3 && failOnce) { failOnce = false; return Promise.reject(new Error('分页失败')); }
    return Promise.resolve(makePage(p));
  });
  page.onLoad();
  await new Promise(r => setImmediate(r));
  await page.onMore();
  await page.onMore(); // 第 3 页失败，可重试
  assert.equal(page.data.items.length, 40);
  assert.equal(page.data.page, 2);
  await page.onRetry();
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.page, 3);

  page._hasShown = true;
  failSilent = true;
  await page.onShow(); // 静默刷新第 1 页失败，保留已翻页数据
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.page, 3);
  await page.onRetry(); // 重试应继续静默刷新，而不是把列表重置成第 1 页
  assert.equal(page.data.items.length, 45);
  assert.equal(page.data.page, 3);
  assert.equal(page.data.hasMore, false);

  // 发布新印记后总数增长，继续触底应从下一页接着拉，不重拉第 2/3 页。
  total = 46;
  await page.onShow();
  assert.equal(page.data.hasMore, true);
  await page.onMore();
  assert.equal(calls[calls.length - 1], 4);
  assert.equal(page.data.items.length, 46);
  assert.equal(new Set(page.data.items.map(item => item.id)).size, 46);
});

test('home dedupes overlapping pages when new posts shift pagination offsets', async () => {
  // 第 1 页拉取后新发布一条 id=100，导致第 2 页起点后移并与已有卡片重叠。
  const pages = {
    1: { items: [1, 2].map(id => ({ id: String(id) })), total: 5, page: 1, hasMore: true },
    2: { items: [2, 3, 4].map(id => ({ id: String(id) })), total: 5, page: 2, hasMore: false }
  };
  const { page } = mountHomeWithFeed(p => pages[p]);
  page.onLoad();
  await new Promise(r => setImmediate(r));
  await page.onMore();
  assert.deepEqual(page.data.items.map(item => item.id), ['1', '2', '3', '4']);
});

function deferredDetail(){
  let resolve,reject
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no})
  return {promise,resolve,reject}
}
test('explicit recipient, single submit and retained retry',async()=>{
  const sent=[], notices=[],pending=deferredDetail()
  const api={listShareConversations:async()=>[
    {id:'11',title:'云 · 拾光号 1'},{id:'12',title:'云 · 拾光号 2'},{id:'19',title:'群聊 · 云 · #19',type:'GROUP'}],
    sharePostToConversation(id){sent.push(id);return sent.length===1?pending.promise:Promise.resolve({})}}
  const p=mount('pages/detail/index.js',{api,wx:{showToast:o=>notices.push(o.title)}})
  p._generation=0;p.postId='7'
  await p.onShareToChat()
  assert.equal(p.data.shareSelectedId,'')
  p.onConfirmShare()
  p.onShareConversationChange({detail:{value:'99'}})
  assert.equal(p.data.shareSelectedId,'')
  p.onShareConversationChange({detail:{value:'1'}})
  p.onShareTabChange({currentTarget:{dataset:{tab:'CIRCLE'}}})
  assert.equal(p.data.shareSelectedId,'')
  p.onShareTabChange({currentTarget:{dataset:{tab:'FRIEND'}}})
  p.onShareConversationChange({detail:{value:'2'}})
  const attempt=p.onConfirmShare()
  p.onConfirmShare();p.onCloseShare();p.onShareTabChange({currentTarget:{dataset:{tab:'CIRCLE'}}})
  pending.reject(Error('失败'));await attempt
  assert.deepEqual(sent,['12']);assert.equal(p.data.showShare,true)
  assert.equal(p.data.shareSelectedId,'12');assert.match(p.data.shareError,/失败/)
  assert.equal(notices.some(t=>t.includes('已转发')),false)
  await p.onConfirmShare()
  assert.deepEqual(sent,['12','12']);assert.match(notices.at(-1),/云 · 拾光号 2/)
  assert.equal(p.data.showShare,false)
})
for(const order of ['full-first','quiet-first','quiet-error','full-error','unload']){
 test('rating vs pull refresh '+order,async()=>{
   const full=deferredDetail(), quiet=deferredDetail(),queue=[full,quiet]
   const p=mount('pages/detail/index.js',{api:{getPostV2:()=>queue.shift().promise,ratePost:async()=>{}},wx:{showToast(){},stopPullDownRefresh(){}}})
   p._generation=0;p.postId='7'
   p.setData({loading:false,post:{id:'7',title:'before'},photoIndex:1})
   const snapshots=[]
   p.setData=patch=>{snapshots.push(patch);for(const [key,v] of Object.entries(patch)){
      if(key.startsWith('post.'))p.data.post[key.slice(5)]=v;else p.data[key]=v
   }}
   const refresh=p.onPullDownRefresh(), rating=p.onRate({currentTarget:{dataset:{value:4}}})
   await Promise.resolve()
   const before=snapshots.length
   if(order==='unload')p.onUnload()
   const data={id:'7',title:'after',media:[],imageUrls:['a','b'],ratingCount:1,ratingAvg:2,myRating:2,reactions:[]}
   if(order==='full-first'){full.resolve(data);await refresh}
   if(order==='quiet-error')quiet.reject(Error('offline'));else quiet.resolve({...data,ratingCount:2,ratingAvg:3,myRating:4})
   await rating
   if(order==='full-error')full.reject(Error('offline'));else full.resolve(data)
   await refresh
   if(order==='unload'){assert.equal(snapshots.length,before);return}
   assert.equal(p.data.loading,false)
   assert.equal(snapshots.some(s=>s.loading===true),false)
   assert.equal(p.data.photoIndex,1)
   assert.equal(p.data.myRating,4)
   assert.equal(p.data.post.title,order==='full-error'?'before':'after')
   if(order!=='quiet-error')assert.equal(p.data.post.ratingAvg,3)
 })
}
