const { test } = require('node:test');
const assert = require('node:assert/strict');
const model = require('../services/week2-model');
const client = require('../services/client');

test('visibility feed tab and reaction types normalize safely', () => {
  assert.equal(model.visibility('private'), 'PRIVATE');
  assert.equal(model.visibility('其他'), 'PUBLIC');
  assert.equal(model.feedTab('HOT'), 'hot');
  assert.equal(model.feedTab('unknown'), 'latest');
  assert.equal(model.reactionType('warm'), 'WARM');
  assert.throws(() => model.reactionType('LIKE'), /回响类型无效/);
});

test('date and capsule unlock time validate format and ordering', () => {
  assert.equal(model.normalizeDate('2026-11-24'), '2026-11-24');
  assert.throws(() => model.normalizeDate('2026-02-30'), /日期不存在/);
  const now = Date.parse('2026-11-24T10:00:00');
  assert.throws(() => model.normalizeUnlockAt('2026-11-24 09:00:00', now), /晚于现在/);
  assert.equal(model.normalizeUnlockAt('2026-12-01 08:00:00', now), '2026-12-01 08:00:00');
});

test('validateDraft accepts multi-image media, visibility and event date', () => {
  const draft = model.validateDraft({
    title: '周末晚霞',
    content: '和同学一起看晚霞',
    media: [
      { url: 'wxfile://a.jpg', type: 'IMAGE' },
      { url: 'wxfile://b.jpg', type: 'IMAGE' }
    ],
    eventDate: '2026-11-20',
    visibility: 'CONNECTIONS',
    tagIds: ['2'],
    now: Date.parse('2026-11-24T10:00:00')
  });
  assert.equal(draft.media.length, 2);
  assert.equal(draft.visibility, 'CONNECTIONS');
  assert.equal(draft.eventDate, '2026-11-20');
  assert.deepEqual(draft.tagIds, ['2']);
});

test('validateDraft rejects more than nine media or two videos', () => {
  const base = { title: '标题', content: '正文' };
  const nine = Array.from({ length: 10 }, (_, i) => ({ url: 'wxfile://' + i + '.jpg' }));
  assert.throws(() => model.validateDraft(Object.assign({}, base, { media: nine })), /最多选择 9/);
  assert.throws(() => model.validateDraft(Object.assign({}, base, {
    media: [
      { url: 'wxfile://a.mp4', type: 'VIDEO' },
      { url: 'wxfile://b.mp4', type: 'VIDEO' }
    ]
  })), /最多上传 1 个视频/);
});

test('toPayload maps uploaded URLs back to media and keeps legacy imageUrl', () => {
  const draft = model.validateDraft({
    title: '标题', content: '正文',
    media: [{ url: 'wxfile://a.jpg', type: 'IMAGE' }, { url: 'wxfile://b.mp4', type: 'VIDEO' }],
    visibility: 'PRIVATE'
  });
  const payload = model.toPayload(draft, [
    { path: 'wxfile://a.jpg', url: 'https://cdn.test/a.jpg' },
    { path: 'wxfile://b.mp4', url: 'https://cdn.test/b.mp4' }
  ]);
  assert.equal(payload.imageUrl, 'https://cdn.test/a.jpg');
  assert.equal(payload.media[0].url, 'https://cdn.test/a.jpg');
  assert.equal(payload.media[1].type, 'VIDEO');
  assert.equal(payload.visibility, 'PRIVATE');
});

test('normalizePost second-week fields keep large IDs as strings', () => {
  const post = model.normalizePost({
    id: '9007199254740993',
    title: '晚霞',
    content: '正文',
    imageUrl: 'https://cdn.test/a.jpg',
    rating_avg: 4.5, rating_count: 3,
    visibility: 'PRIVATE', event_date: '2026-11-20',
    unlock_at: '2026-12-01 08:00:00'
  });
  assert.equal(post.id, '9007199254740993');
  assert.equal(post.imageUrls[0], 'https://cdn.test/a.jpg');
  assert.equal(post.ratingAvg, 4.5);
  assert.equal(post.visibility, 'PRIVATE');
  assert.equal(post.eventDate, '2026-11-20');
});

test('buildFeedQuery and buildSearchQuery only keep filled filters', () => {
  assert.deepEqual(model.buildFeedQuery('HOT', 2, 10), { page: 2, pageSize: 10, tab: 'hot' });
  const query = model.buildSearchQuery({
    keyword: ' 晚霞 ', startDate: '2026-11-01', endDate: '2026-11-30',
    mediaType: 'image', sortBy: 'rating', sortOrder: 'DESC', circleId: '5'
  }, 1, 20);
  assert.equal(query.keyword, '晚霞');
  assert.equal(query.startDate, '2026-11-01');
  assert.equal(query.mediaType, 'IMAGE');
  assert.equal(query.sortOrder, 'desc');
  assert.equal(query.circleId, '5');
  assert.throws(() => model.buildSearchQuery({ startDate: '2026-11-30', endDate: '2026-11-01' }), /区间顺序/);
});

test('rating report and reply validate before sending', () => {
  assert.equal(model.rating(5), 5);
  assert.throws(() => model.rating(6), /1–5 星/);
  assert.deepEqual(model.report('POST', '9007199254740993', '广告'), {
    targetType: 'POST', targetId: '9007199254740993', reason: '广告'
  });
  const reply = model.reply('写得真好', '7', '3');
  assert.deepEqual(reply, { content: '写得真好', parentCommentId: '7', replyToUserId: '3' });
  assert.throws(() => model.reply('好', '0'), /无效/);
});

test('normalizeComments and canDeleteComment respect author IDs as strings', () => {
  const comments = model.normalizeComments({
    items: [{ id: '9007199254740993', content: '留言', author: { id: '2' }, parent_id: '8' }]
  });
  assert.equal(comments[0].id, '9007199254740993');
  assert.equal(comments[0].parentCommentId, '8');
  assert.equal(model.canDeleteComment(comments[0], '2'), true);
  assert.equal(model.canDeleteComment(comments[0], '3'), false);
});

test('client second-week endpoints use correct paths methods and payloads', async () => {
  const calls = [];
  client.configure({
    baseUrl: 'https://example.test/api',
    getToken: () => 'signed',
    request(options) {
      calls.push(options);
      const data = options.method === 'GET'
        ? { items: [], total: 0, page: 1, pageSize: 20 }
        : { id: '1', title: 't', content: 'c' };
      options.success({ statusCode: 200, data: { code: 0, data } });
    }
  });
  await client.listFeed({ tab: 'hot', page: 1 });
  assert.equal(calls[0].url, 'https://example.test/api/posts');
  assert.equal(calls[0].data.tab, 'hot');
  await client.ratePost('3', 4);
  assert.equal(calls[1].method, 'PUT');
  assert.equal(calls[1].url, 'https://example.test/api/posts/3/rating');
  assert.deepEqual(calls[1].data, { score: 4 });
  await client.toggleReaction('3', 'WARM', true);
  assert.equal(calls[2].method, 'DELETE');
  // 取消回响：后端从 URL query 读取 type，请求体不再携带。
  assert.equal(calls[2].url, 'https://example.test/api/posts/3/reactions?type=WARM');
  assert.equal(calls[2].data, undefined);
  await client.deletePost('3');
  assert.equal(calls[3].method, 'DELETE');
  assert.equal(calls[3].url, 'https://example.test/api/posts/3');
  await client.submitReport('POST', '3', '违规');
  assert.equal(calls[4].url, 'https://example.test/api/reports');
  assert.deepEqual(calls[4].data, { targetType: 'POST', targetId: '3', reason: '违规' });
});

test('client uploadMedia uses video endpoint and returns path-to-url mapping', async () => {
  let received;
  client.configure({
    baseUrl: 'https://example.test/api',
    getToken: () => 'signed',
    upload(options) {
      received = options;
      options.success({ statusCode: 200, data: JSON.stringify({ code: 0, data: { imageUrl: 'https://cdn.test/v.mp4' } }) });
    }
  });
  const uploaded = await client.uploadMedia('wxfile://v.mp4', 'VIDEO');
  assert.equal(received.url, 'https://example.test/api/files/videos');
  assert.equal(received.name, 'file');
  assert.deepEqual(uploaded, { path: 'wxfile://v.mp4', type: 'VIDEO', url: 'https://cdn.test/v.mp4' });
});

test('adding a reaction still posts type in body while cancel uses URL query', async () => {
  const calls = [];
  client.configure({
    baseUrl: 'https://example.test/api',
    getToken: () => 'signed',
    request(options) {
      calls.push(options);
      options.success({ statusCode: 200, data: { code: 0, data: {} } });
    }
  });
  await client.toggleReaction('8', 'FAVORITE', false);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, 'https://example.test/api/posts/8/reactions');
  assert.deepEqual(calls[0].data, { type: 'FAVORITE' });
  await client.toggleReaction('8', 'FAVORITE', true);
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(calls[1].url, 'https://example.test/api/posts/8/reactions?type=FAVORITE');
  assert.equal(calls[1].data, undefined);
});

test('resonance normalization keeps backend kind label and eventDay', () => {
  const items = model.normalizeResonances({
    items: [{ kind: 'LOCATION', label: '图书馆', eventDay: '2026-11-24', postCount: 5, userCount: 3 }]
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '图书馆');
  assert.equal(items[0].count, 5);
  assert.equal(items[0].kind, 'LOCATION');
  assert.equal(items[0].label, '图书馆');
  assert.equal(items[0].eventDay, '2026-11-24');
  assert.deepEqual(items[0].postIds, []);
});

test('legacy resonance cards without a group date can still open search or a post', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  let navigateFilters;
  let detailId;
  const api = {
    listFeed: async () => ({ items: [], total: 0, page: 1, pageSize: 20, hasMore: false }),
    loadResonances: async () => [],
    openDetail: id => { detailId = id; },
    openSearchWith: async filters => { navigateFilters = filters; }
  };
  let definition;
  const context = {
    require: id => (String(id).indexOf('client') !== -1 ? api : model),
    Page: value => { definition = value; },
    Component: value => { definition = value; },
    wx: { showToast() {}, showLoading() {}, stopPullDownRefresh() {}, navigateTo() {}, reLaunch() {} },
    console,
    Promise
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'pages/home/index.js'), 'utf8'), context);
  const page = Object.assign({ data: JSON.parse(JSON.stringify(definition.data)), setData(v) { Object.assign(this.data, v); } }, definition);
  page.data.resonances = [{ id: 'r1', kind: 'TOPIC', label: '摄影', eventDay: '', postIds: [], title: '摄影', count: 3 }];
  await page.onResonance({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(detailId, undefined, 'no postIds must not open detail');
  assert.equal(navigateFilters.keyword, '摄影');
  assert.equal(navigateFilters.eventStartDate, '');
  assert.equal(navigateFilters.eventEndDate, '');

  page.data.resonances = [{ id: 'r2', kind: 'LOCATION', label: '运动场', eventDay: '', postIds: ['11'], title: '运动场', count: 2 }];
  await page.onResonance({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(detailId, '11', 'postIds present must open first detail');
});

test('report dialog container stops propagation without closing on inner tap', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const wxml = fs.readFileSync(path.join(__dirname, '..', 'pages/detail/index.wxml'), 'utf8');
  const dialog = wxml.match(/<view class="paper report-dialog"[^>]*>/);
  assert.ok(dialog, 'report dialog container must exist');
  assert.match(dialog[0], /catchtap="onReportDialogTap"/);
  assert.doesNotMatch(dialog[0], /onReportCancel/);
  // 两种举报流程共用同一弹窗：印记入口与评论入口都设置 showReport。
  let definition;
  const context = {
    require: () => ({}),
    Page: value => { definition = value; },
    wx: { getStorageSync: () => ({ id: '2' }) }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'pages/detail/index.js'), 'utf8'), context);
  const page = Object.assign({ data: {}, setData(v) { Object.assign(this.data, v); } }, definition);
  page.onReport();
  assert.equal(page.data.showReport, true);
  assert.equal(page.data.reportTarget, 'POST');
  page.onReportComment({ detail: { commentId: '55' } });
  assert.equal(page.data.showReport, true);
  assert.equal(page.data.reportTarget, 'COMMENT');
  assert.equal(page.data.reportCommentId, '55');
  assert.doesNotThrow(() => page.onReportDialogTap());
  assert.equal(page.data.showReport, true, 'inner tap must not close dialog');
  page.onReportCancel();
  assert.equal(page.data.showReport, false);
});

function mountPublish(api = {}) {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const file = require.resolve('../pages/publish/index.js');
  let page;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(definition) { page = definition; },
    require(id) {
      if (id.endsWith('/client')) return api;
      return id.endsWith('/week2-model') ? model : require('../services/post-model');
    },
    wx: {}
  });
  page.setData = changes => Object.assign(page.data, changes);
  page.setData({ title: '联调', content: '示例文字' });
  return page;
}

test('publish picker preserves the selected visibility through request serialization', () => {
  const page = mountPublish();
  for (const [i, expected] of ['PUBLIC', 'CONNECTIONS', 'PRIVATE'].entries()) {
    for (const value of [i, String(i)]) {
      page.onVisibilityChange({ detail: { value } });
      const payload = model.toPayload(model.validateDraft(page.data), []);
      assert.equal(payload.visibility, expected);
    }
  }
  for (const value of [undefined, null, '', 3, -1, false, 0.5, 'abc']) {
    page.onVisibilityChange({ detail: { value } });
    assert.equal(page.data.visibility, 'PRIVATE');
  }
});

test('circle selection uses the real ID, restores an edited post and can be cleared', async () => {
  const id = '9007199254740993';
  const page = mountPublish({
    loadCircles: async () => [{ label: '摄影', value: id }],
    getPostV2: async () => ({ title: '标题', content: '正文', tags: [], circleId: id })
  });
  await page.loadCircles();
  await page.loadPost('8');
  assert.equal(page.data.circleIndex, 1);
  page.onCircleChange({ detail: { value: 0 } });
  assert.equal(page.data.circleId, '');
  page.onCircleChange({ detail: { value: '1' } });
  assert.equal(model.toPayload(model.validateDraft(page.data), []).circleId, id);
  await page.loadCircles();
  assert.equal(page.data.circleIndex, 1);
  assert.equal(page.data.circleOptions.length, 2);
});
