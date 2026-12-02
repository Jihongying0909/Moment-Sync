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
  assert.deepEqual(calls[1].data, { rating: 4 });
  await client.toggleReaction('3', 'WARM', true);
  assert.equal(calls[2].method, 'DELETE');
  assert.equal(calls[2].url, 'https://example.test/api/posts/3/reactions');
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
