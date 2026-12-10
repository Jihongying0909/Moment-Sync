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
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: () => Promise.resolve({
      totalCount: 1, unlockedCount: 0,
      items: [{ id: '3', name: '杜鹃山落羽杉', campus: 'YUEHAI' }]
    }),
    uploadMedia: () => Promise.resolve({ url: 'https://cdn.test/a.jpg' }),
    createPost: payload => { postedPayload = payload; return Promise.resolve(created); },
    openHome: () => {}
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
  // 越界索引回落到第一项。
  page.onVisibilityChange({ detail: { value: '9' } });
  assert.equal(page.data.visibility, 'PUBLIC');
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
  // 会话按「好友 / 圈子」分组，默认选中好友分组第一个。
  assert.equal(page.data.shareConversations.length, 2);
  assert.equal(page.data.shareFriendOptions.length, 1);
  assert.equal(page.data.shareCircleOptions.length, 1);
  assert.equal(page.data.shareTab, 'FRIEND');
  assert.equal(page.data.shareSelectedId, '11');

  // 切到「圈子」标签，下拉框选项与默认选中项同步。
  page.onShareTabChange({ currentTarget: { dataset: { tab: 'CIRCLE' } } });
  assert.equal(page.data.shareTab, 'CIRCLE');
  assert.equal(page.data.shareOptions[0].id, '22');
  assert.equal(page.data.shareSelectedId, '22');

  // 下拉框按索引选中并发送。
  page.onShareConversationChange({ detail: { value: '0' } });
  await page.onConfirmShare();
  assert.deepEqual(sent, { cid: '22', pid: '77' });
  assert.equal(page.data.showShare, false);

  // 兼容旧的按 id 直接转发入口。
  await page.onPickConversation({ currentTarget: { dataset: { id: '11' } } });
  assert.deepEqual(sent, { cid: '11', pid: '77' });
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
  assert.equal(page.data.shareSelectedId, '33');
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

  const wxml = fs.readFileSync(path.join(__dirname, '..', 'components/post-card/index.wxml'), 'utf8');
  assert.match(wxml, /wx:for="{{coverImages}}"/);
  assert.doesNotMatch(wxml, /src="{{post.imageUrl}}"/);
  const style = fs.readFileSync(path.join(__dirname, '..', 'style.wxss'), 'utf8');
  assert.match(style, /\.post-image\s*\{[^}]*flex:\s*0 0 216rpx[^}]*width:\s*216rpx[^}]*height:\s*168rpx/);
});

// 通用可点击选择弹层：核心生成逻辑 + 页面已全部替换原生 picker。
test('tap-picker core builds selector/date/time options with stable change values', () => {
  const core = require('../../../components/tap-picker/core');

  // selector：detail.value 仍是索引字符串，页面 handler 无需改动。
  const range = [{ value: 'PUBLIC', label: '所有人公开' }, { value: 'PRIVATE', label: '仅自己' }];
  const selector = core.buildSelectorOptions(range, 'label', 1);
  assert.equal(selector.length, 2);
  assert.equal(selector[1].value, '1');
  assert.equal(selector[1].label, '仅自己');
  assert.equal(selector[1].selected, true);
  assert.equal(selector[0].selected, false);

  // date：受 start/end 约束，端点可选，选中态可回显。
  const dates = core.buildDateOptions('2026-12-05', '2026-12-01', '2026-12-10');
  assert.deepEqual(dates.map(o => o.value), [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'
  ]);
  assert.equal(dates.filter(o => o.selected).length, 1);
  assert.equal(dates.find(o => o.selected).value, '2026-12-05');

  // 未来区间（胶囊开启）：最小值是明天，今天不可选。
  const unlock = core.buildDateOptions('', '2026-12-11', '2027-01-10');
  assert.equal(unlock[0].value, '2026-12-11');
  assert.ok(unlock.every(o => o.value >= '2026-12-11'));

  // time：HH:mm 格式，非步长值补项以免选中态丢失。
  const times = core.buildTimeOptions('10:07', 5);
  assert.ok(times.some(o => o.value === '00:00'));
  assert.ok(times.some(o => o.value === '10:05'));
  assert.equal(times.find(o => o.value === '10:07').selected, true);
});

test('all native pickers are replaced by clickable tap-picker', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const pages = [
    'modules/post/pages/publish/index.wxml',
    'modules/post/pages/detail/index.wxml',
    'modules/memory/pages/timeline/index.wxml',
    'modules/scenery/pages/postcard/index.wxml',
    'modules/search-comment/pages/search/index.wxml',
    'modules/social/pages/buddy-editor/index.wxml'
  ];
  let total = 0;
  for (const page of pages) {
    const wxml = fs.readFileSync(path.join(root, page), 'utf8');
    assert.doesNotMatch(wxml, /<picker[\s>]/, page + ' still has native picker');
    total += (wxml.match(/<tap-picker/g) || []).length;
  }
  assert.equal(total, 15);
  assert.match(fs.readFileSync(path.join(root, 'app.json'), 'utf8'), /"tap-picker"\s*:\s*"\/components\/tap-picker\/index"/);
});

test('detail page no longer shows visibility and reactions have neutral border', () => {
  const root = path.join(__dirname, '..');
  const wxml = fs.readFileSync(path.join(root, 'pages/detail/index.wxml'), 'utf8');
  assert.doesNotMatch(wxml, /可见范围/);
  const wxss = fs.readFileSync(path.join(root, 'pages/detail/index.wxss'), 'utf8');
  assert.match(wxss, /\.reaction::after\s*\{\s*border:\s*0;/);
  assert.match(wxss, /\.reaction\s*\{[^}]*background:\s*#ffffff/);
  assert.match(wxss, /\.reaction\.active\s*\{[^}]*background:\s*#f2e4ad/);
});
