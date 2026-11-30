const { test } = require('node:test');
const assert = require('node:assert/strict');
const client = require('../services/client');

test('advancedSearch filters empty conditions and normalizes posts', async () => {
  let received;
  client.configure({ baseUrl: 'https://example.test/api', getToken: () => 'token', request(options) {
    received = options;
    options.success({ statusCode: 200, data: { code: 0, data: {
      items: [{ id: '9007199254740993', title: '晚霞', content: '正文' }], total: 1, page: 1, pageSize: 20
    } } });
  } });
  const result = await client.advancedSearch({ keyword: '晚霞', mediaType: 'IMAGE', sortBy: 'rating' }, 1, 20);
  assert.equal(received.url, 'https://example.test/api/posts/search');
  assert.equal(received.data.keyword, '晚霞');
  assert.equal(received.data.mediaType, 'IMAGE');
  assert.equal(received.data.sortBy, 'rating');
  assert.equal('startDate' in received.data, false);
  assert.equal(result.items[0].id, '9007199254740993');
});

test('reply deleteComment and report hit correct endpoints with string IDs', async () => {
  const calls = [];
  client.configure({ baseUrl: 'https://example.test/api', getToken: () => 'token', request(options) {
    calls.push(options);
    options.success({ statusCode: 200, data: { code: 0, data: {} } });
  } });
  await client.reply('7', '写得真好', '8', '3');
  assert.equal(calls[0].url, 'https://example.test/api/posts/7/comments');
  assert.deepEqual(calls[0].data, { content: '写得真好', parentCommentId: '8', replyToUserId: '3' });
  await client.deleteComment('9007199254740993');
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(calls[1].url, 'https://example.test/api/comments/9007199254740993');
  await client.report('COMMENT', '8', '广告');
  assert.equal(calls[2].url, 'https://example.test/api/reports');
  assert.deepEqual(calls[2].data, { targetType: 'COMMENT', targetId: '8', reason: '广告' });
});

test('reply validates content and parent ID before request', async () => {
  client.configure({ baseUrl: 'https://example.test/api', getToken: () => 'token', request() {
    assert.fail('invalid input must not hit network');
  } });
  await assert.rejects(client.reply('7', '', '8'), /1–500/);
  await assert.rejects(client.reply('7', '好', '0'), /无效/);
});
