// 留言面板 v3：头像 + 气泡图标 + 灰框回复，正文/灰框点击可回复作者。
// 后端只接受回复一级评论，灰框子回复提交时 parentId 用一级评论 id，replyToUserId 指向被回复者。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function mount(stubs = {}) {
  let definition;
  const context = {
    require: () => stubs.api || {},
    Component: value => { definition = value; },
    wx: { showToast() {}, showModal() {}, ...(stubs.wx || {}) },
    console, Promise
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'components/comment-panel/index.js'), 'utf8'), context);
  const instance = Object.assign({}, definition, definition.methods || {});
  instance.data = JSON.parse(JSON.stringify(definition.data || {}));
  instance.setData = patch => Object.assign(instance.data, patch);
  return instance;
}

test('threadComments groups child replies and precomputes author badges', () => {
  const panel = mount();
  panel.data.postAuthorId = '9';
  panel.data.currentUserId = '3';
  const items = panel.threadComments([
    { id: '1', content: '一级留言', author: { id: '3', nickname: '小频' }, parentCommentId: '' },
    { id: '2', content: '作者回复', author: { id: '9', nickname: '作者' }, parentCommentId: '1' },
    { id: '3', content: '另一条', author: { id: '4', nickname: '阿橙' }, parentCommentId: '' }
  ]);
  assert.equal(items.length, 2);
  assert.equal(items[0].children.length, 1);
  assert.equal(items[0].children[0].isAuthor, true);
  assert.equal(items[0].avatarInitial, '小');
  assert.equal(items[0].isOwn, true);
  assert.equal(items[1].isOwn, false);

  // 已分组数据重算不丢 children（postAuthorId 异步到达时触发）。
  panel.data.items = items;
  panel.onAuthorChange();
  assert.equal(panel.data.items[0].children.length, 1);
  assert.equal(panel.data.items[0].children[0].isAuthor, true);
});

test('tapping comment text or grey reply box targets correct parent and reply user', () => {
  const panel = mount();
  panel.data.items = [
    { id: '1', author: { id: '3', nickname: '小频' }, parentCommentId: '', children: [
      { id: '2', author: { id: '9', nickname: '作者' }, parentCommentId: '1' }
    ] }
  ];

  // 点留言正文 → 回复一级作者，parentId = 一级留言 id。
  panel.onReply({ currentTarget: { dataset: { id: '1', name: '小频', authorId: '3' } } });
  assert.equal(panel.data.replyingTo.id, '1');
  assert.equal(panel.data.replyingTo.authorId, '3');
  assert.equal(panel.data.replyingTo.name, '小频');

  // 点灰框回复 → parentId 仍是一级留言 id（后端限制），回复对象是灰框作者。
  panel.onReply({ currentTarget: { dataset: { id: '2', name: '作者', authorId: '9' } } });
  assert.equal(panel.data.replyingTo.id, '1');
  assert.equal(panel.data.replyingTo.authorId, '9');
  assert.equal(panel.data.replyingTo.name, '作者');
});

test('v3 template keeps notebook skin and binds reply on text and grey box', () => {
  const root = path.join(__dirname, '..', 'components/comment-panel');
  const wxml = fs.readFileSync(path.join(root, 'index.wxml'), 'utf8');
  assert.match(wxml, /class="comment-text comment-text-tap"[^>]*bindtap="onReply"/);
  assert.match(wxml, /class="replybox replybox-tap"[^>]*bindtap="onReply"/);
  assert.match(wxml, /icon-bubble\.png/);
  assert.match(wxml, /class="author-tag"/);
  const wxss = fs.readFileSync(path.join(root, 'index.wxss'), 'utf8');
  assert.match(wxss, /\.replybox\s*\{[^}]*background:\s*#f2f2ec/);
  assert.match(wxss, /\.author-tag\s*\{[^}]*background:\s*#f2df96/);
  // 原手账皮肤仍在：虚线分隔与绿横幅未被替换。
  assert.match(wxss, /border-top:\s*2rpx dashed #d4d8c8/);
  assert.match(wxss, /background:\s*#dce7cf/);
});

test('deleting another comment while uploading images does not leave send button disabled', async () => {
  let uploadResolve;
  const uploadPending = new Promise(resolve => { uploadResolve = resolve; });
  let chooseSuccess;
  const api = {
    comments: () => Promise.resolve({ items: [], total: 0, pageSize: 20 }),
    deleteComment: () => Promise.resolve({}),
    uploadImage: () => uploadPending,
    publish: () => Promise.resolve({ id: 'new' })
  };
  const panel = mount({
    api,
    wx: {
      chooseMedia: opts => { chooseSuccess = opts.success; },
      showModal: opts => opts.success({ confirm: true })
    }
  });
  panel._ready = true;
  panel.data.postId = '1';
  panel._generation = 1;
  panel.triggerEvent = () => {};

  panel.chooseImages();
  assert.equal(typeof chooseSuccess, 'function');
  const uploading = chooseSuccess({ tempFiles: [{ tempFilePath: 'tmp1', size: 100 }] });
  assert.equal(panel.data.uploading, true);

  // 上传期间删除其他评论：refresh() 会递增 _generation，但不应中断上传。
  panel.onDeleteComment({ currentTarget: { dataset: { id: '2' } } });
  await new Promise(r => setImmediate(r));
  assert.ok(panel._generation > 1);

  uploadResolve('https://cdn.example.com/pic.png');
  await uploading;
  assert.equal(panel.data.uploading, false);
  assert.equal(panel.data.imageUrls.length, 1);
  assert.equal(panel.data.imageUrls[0], 'https://cdn.example.com/pic.png');

  // 发送按钮不再被 uploading 卡住，可正常提交。
  panel.data.content = '带图评论';
  await panel.onSubmit();
  assert.equal(panel.data.sending, false);
  assert.equal(panel.data.content, '');
  assert.equal(panel.data.imageUrls.length, 0);
});

test('submitting while comments refresh still clears the composer', async () => {
  let publishResolve;
  const publishPending = new Promise(resolve => { publishResolve = resolve; });
  const api = {
    comments: () => Promise.resolve({ items: [], total: 0, pageSize: 20 }),
    publish: () => publishPending
  };
  const panel = mount({ api });
  panel._ready = true;
  panel.data.postId = '1';
  panel.data.content = '评论内容';
  panel.triggerEvent = () => {};
  panel._generation = 1;

  const sending = panel.onSubmit();
  assert.equal(panel.data.sending, true);
  // 其他来源触发列表刷新（递增 _generation）不应让已提交成功的评论留在输入框。
  panel.refresh();
  assert.equal(panel._generation, 2);

  publishResolve({ id: 'new' });
  await sending;
  assert.equal(panel.data.sending, false);
  assert.equal(panel.data.content, '');
});

test('child replies keep imageUrls and own flag, and support delete/report by child id', async () => {
  let deletedId = '';
  const panel = mount({
    api: {
      deleteComment: id => { deletedId = String(id); return Promise.resolve({}); }
    },
    wx: { showModal: opts => opts.success({ confirm: true }) }
  });
  panel.data.currentUserId = '3';
  panel.data.postAuthorId = '9';
  const items = panel.threadComments([
    { id: '1', content: '一级留言', author: { id: '9', nickname: '作者' }, parentCommentId: '' },
    { id: '2', content: '带图回复', author: { id: '3', nickname: '小频' },
      parentCommentId: '1', imageUrls: ['https://cdn.example.com/reply.png'] },
    { id: '4', content: '他人回复', author: { id: '8', nickname: '阿橙' },
      parentCommentId: '1', imageUrls: ['https://cdn.example.com/other.png'] }
  ]);
  assert.equal(items[0].children.length, 2);
  assert.deepEqual(items[0].children[0].imageUrls, ['https://cdn.example.com/reply.png']);
  assert.equal(items[0].children[0].isOwn, true);
  assert.equal(items[0].children[1].isOwn, false);

  // 删除与举报都针对二级评论自身 ID，而不是父评论 ID。
  panel._generation = 1;
  panel.onDeleteComment({ currentTarget: { dataset: { id: '2' } } });
  await new Promise(r => setImmediate(r));
  assert.equal(deletedId, '2');

  const reports = [];
  panel.triggerEvent = (name, detail) => reports.push({ name, detail });
  panel.onReportComment({ currentTarget: { dataset: { id: '4' } } });
  assert.equal(reports.length, 1);
  assert.equal(reports[0].name, 'report');
  assert.equal(reports[0].detail.commentId, '4');
});

test('child reply template renders images and delete/report without triggering reply', () => {
  const root = path.join(__dirname, '..', 'components/comment-panel');
  const wxml = fs.readFileSync(path.join(root, 'index.wxml'), 'utf8');
  const replybox = wxml.slice(wxml.indexOf('class="replybox replybox-tap"'));
  assert.match(replybox, /wx:for="\{\{child\.imageUrls\}\}"[^>]*class="reply-image"/);
  assert.match(replybox, /catchtap="previewImage"/);
  assert.match(replybox, /wx:if="\{\{child\.isOwn\}\}"[^>]*catchtap="onDeleteComment"/);
  assert.match(replybox, /wx:else[^>]*catchtap="onReportComment"/);
  const wxss = fs.readFileSync(path.join(root, 'index.wxss'), 'utf8');
  assert.match(wxss, /\.reply-images\s*\{/);
  assert.match(wxss, /\.reply-tools\s*\{/);
});
