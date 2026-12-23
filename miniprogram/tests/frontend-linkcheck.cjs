// 前后端真实联调：用 Node 的 http 模块作为 wx.request 替代，驱动真实前端 client。
// 用法：node frontend-linkcheck.cjs <baseUrl> <token>
// 前提：后端已启动且已 seed（联调测试会给出随机端口与 JWT）。
var http = require('http');
var https = require('https');
var postClient = require('../modules/post/services/client');
var commentClient = require('../modules/search-comment/services/client');

var base = process.argv[2];
var token = process.argv[3];
var resultFile = process.argv[4];
if (!base) {
  console.error('usage: node frontend-linkcheck.cjs <baseUrl> [token] [resultFile]');
  process.exit(2);
}

function rawRequest(method, urlPath, data, authToken) {
  return new Promise(function (resolve, reject) {
    var url = new URL(base + urlPath);
    var transport = url.protocol === 'https:' ? https : http;
    var payload = data ? JSON.stringify(data) : null;
    var headers = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = 'Bearer ' + authToken;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    var req = transport.request({
      hostname: url.hostname, port: url.port, path: url.pathname + url.search,
      method: method, headers: headers, timeout: 10000
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var body;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch (e) { body = {}; }
        resolve({ statusCode: res.statusCode, body: body });
      });
    });
    req.on('timeout', function () { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
function finish(status, message) {
  var line = status + ': ' + message;
  console.log(line);
  if (resultFile) {
    try { require('fs').writeFileSync(resultFile, line, 'utf8'); } catch (e) { console.error('write result failed: ' + e.message); }
  }
  if (status !== 'PASS') process.exitCode = 1;
}

function request(options) {
  return new Promise(function (resolve, reject) {
    var url = new URL(options.url);
    var transport = url.protocol === 'https:' ? https : http;
    var payload = options.data ? JSON.stringify(options.data) : null;
    var headers = Object.assign({}, options.header || {});
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    var req = transport.request({
      hostname: url.hostname, port: url.port, path: url.pathname + url.search,
      method: options.method || 'GET', headers: headers, timeout: 10000
    }, function (res) {
      var chunks = [];
      res.on('data', function (chunk) { chunks.push(chunk); });
      res.on('end', function () {
        var text = Buffer.concat(chunks).toString('utf8');
        var body;
        try { body = JSON.parse(text); } catch (e) { body = text; }
        resolve({ statusCode: res.statusCode, data: body });
      });
    });
    req.on('timeout', function () { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

var options = {
  baseUrl: base,
  getToken: function () { return token; },
  request: request,
  openDetail: function (id) { return Promise.resolve(id); },
  openPost: function (id) { return Promise.resolve(id); },
  loadTags: function () { return Promise.resolve([{ id: '1', name: '学习' }]); }
};
postClient.configure(options);
commentClient.configure(options);

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

(async function () {
  // 0. 若未传 token，用真实注册接口获取（联调环境专用账号）
  if (!token) {
    var suffix = Date.now().toString().slice(-8);
    var registered = await rawRequest('POST', '/auth/register', {
      username: 'linkcheck_' + suffix, password: 'LinkCheck@2026', nickname: '联调账号'
    }, null);
    assert(registered.statusCode === 200 && registered.body.code === 0, '注册联调账号应成功');
    token = registered.body.data.token;
    assert(!!token, '注册应返回 JWT');
    console.log('OK register: token acquired');
  }

  // 1. 首页 listFeed：前端归一化的 items 必须有 reactions / commentCount
  var feed = await postClient.listFeed({ page: 1, pageSize: 20 });
  assert(feed.items && feed.items.length > 0, '首页流应返回印记');
  var post = feed.items[0];
  assert(Array.isArray(post.reactions), '首页卡片 reactions 必须是数组');
  assert(typeof post.commentCount === 'number', '首页卡片 commentCount 必须是数字');
  console.log('OK listFeed: items=' + feed.items.length + ' firstId=' + post.id);

  // 2. 首页留言预览：走真实 GET /posts/{id}/comments?page=1&pageSize=2
  var previewRaw = await postClient.request('/posts/' + post.id + '/comments', 'GET', { page: 1, pageSize: 2 });
  assert(previewRaw && Array.isArray(previewRaw.items), '评论预览应返回 items 数组');
  assert(previewRaw.items.length <= 2, '评论预览最多两条');
  console.log('OK commentPreview: count=' + previewRaw.items.length);

  // 3. 收藏点赞：POST -> DELETE FAVORITE
  await postClient.toggleReaction(post.id, 'FAVORITE', false);
  await postClient.toggleReaction(post.id, 'FAVORITE', true);
  console.log('OK toggleReaction FAVORITE on/off');

  // 4. 留言回复：publish 主留言 -> reply 一级评论（parentId 正确）
  var created = await commentClient.publish(post.id, '前端联调主留言');
  assert(created && created.id, 'publish 应返回评论 id');
  await commentClient.reply(post.id, '前端联调回复', created.id, '3');
  var list = await commentClient.comments(post.id, 1);
  assert(list && Array.isArray(list.items), '评论列表应返回 items');
  assert(list.items.some(function (item) { return item.parentId === created.id; }), '回复应带正确的 parentId');
  console.log('OK reply: parentId=' + created.id + ' listCount=' + list.items.length);

  finish('PASS', 'ALL_LINKCHECKS_PASSED');
})().catch(function (error) {
  finish('FAIL', 'LINKCHECK_FAILED: ' + (error && error.message || error));
});
