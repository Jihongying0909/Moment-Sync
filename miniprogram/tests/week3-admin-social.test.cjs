const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('circle client exposes pin, removal, report submission and circle moderation contracts', () => {
  const source = read('miniprogram/modules/social/services/client.js');
  assert.match(source, /\/circles\/\$\{id\(circleId\)\}\/posts\/\$\{id\(postId\)\}\/pin/);
  assert.match(source, /submitReport:[\s\S]*\/reports/);
  assert.match(source, /listCircleReports:[\s\S]*\/reports/);
  assert.match(source, /handleCircleReport:[\s\S]*method: 'PATCH'/);
});

test('circle detail keeps BIGINT ids as strings and gates moderation controls', () => {
  const script = read('miniprogram/modules/social/pages/circle-detail/index.js');
  const template = read('miniprogram/modules/social/pages/circle-detail/index.wxml');
  assert.match(script, /String\(options\.id \|\| ''\)/);
  assert.doesNotMatch(script, /parseInt\(|Number\(/);
  assert.match(template, /wx:if="\{\{detail\.canManage\}\}"/);
  assert.match(template, /data-action="REMOVE_POST"/);
  assert.match(template, /catchtap="reportPost"/);
});

test('admin scenery and agent entries are wired into router and layout', () => {
  const router = read('admin-web/src/router/index.js');
  const layout = read('admin-web/src/layouts/AdminLayout.vue');
  assert.match(router, /path: 'scenery'/);
  assert.match(layout, /to="\/scenery"/);
  assert.match(layout, /AgentAssistantDrawer/);
  assert.match(layout, /AI 运营助手/);
});

test('admin API follows Week 3 scenery, topic and AI endpoint contracts', () => {
  const source = read('admin-web/src/api/admin.js');
  for (const endpoint of ['/admin/scenery/spots', '/admin/scenery/postcards', '/admin/agent/daily-brief', '/ai-suggest', '/admin/topics']) {
    assert.match(source, new RegExp(endpoint.replaceAll('/', '\\/')));
  }
});
