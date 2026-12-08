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
    Promise
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'), context);
  const instance = Object.assign({}, definition);
  instance.data = JSON.parse(JSON.stringify(definition.data || {}));
  instance.setData = patch => Object.assign(instance.data, patch);
  return instance;
}

test('toPayload keeps scenerySpotId as a string BIGINT and drops invalid ids', () => {
  const draft = model.validateDraft({ title: '标题', content: '正文' });
  const payload = model.toPayload(Object.assign({}, draft, { scenerySpotId: '9007199254740993' }), []);
  assert.equal(payload.scenerySpotId, '9007199254740993');
  const invalid = model.toPayload(Object.assign({}, draft, { scenerySpotId: '0' }), []);
  assert.equal(invalid.scenerySpotId, undefined);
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
  const api = {
    loadConfig: () => Promise.resolve({ tags: [], moods: [], locations: [] }),
    loadCircles: () => Promise.resolve([]),
    listScenerySpots: () => Promise.resolve([{ id: '3', name: '杜鹃山落羽杉', campus: 'YUEHAI' }]),
    uploadMedia: () => Promise.resolve({ url: 'https://cdn.test/a.jpg' }),
    createPost: () => Promise.resolve(created),
    openHome: () => {}
  };
  const page = mount('pages/publish/index.js', { api });
  page._generation = 0;
  page.onLoad({ scenerySpotId: '3', scenerySpotName: '杜鹃山落羽杉', campusLocation: '杜鹃山' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.scenerySpotId, '3');
  assert.equal(page.data.campusLocation, '杜鹃山');
  assert.equal(page.data.spotOptions.length, 1);

  page.setData({ title: '落日', content: '很美', media: [], status: 'idle' });
  page.onSubmit();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.stampVisible, true);
  assert.equal(page.data.unlockedStamp.spotName, '杜鹃山落羽杉');
});

test('detail page forwards a post with POST_CARD and refPostId', async () => {
  let sent = null;
  const api = {
    openScenerySpot: id => { sent = id; return Promise.resolve(true); },
    listShareConversations: () => Promise.resolve([{ id: '22', title: '同频群' }]),
    sharePostToConversation: (cid, pid) => { sent = { cid, pid }; return Promise.resolve({}); }
  };
  const page = mount('pages/detail/index.js', { api });
  page._generation = 0;
  page.postId = '77';
  page.setData({ post: { id: '77', scenerySpotId: '9', scenerySpotName: '荔湖' } });

  await page.onOpenScenerySpot();
  assert.equal(sent, '9');

  await page.onShareToChat();
  assert.equal(page.data.shareConversations.length, 1);
  await page.onPickConversation({ currentTarget: { dataset: { id: '22' } } });
  assert.deepEqual(sent, { cid: '22', pid: '77' });
  assert.equal(page.data.showShare, false);
});
