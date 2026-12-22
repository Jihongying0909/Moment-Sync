const {test} = require('node:test');
const assert = require('node:assert/strict');
const {checkTarget, serving} = require('./cloud.cjs');
const {run} = require('./miniapp.cjs');

const target = {envId:'test-env', serverName:'test-service'};
const config = {...target, maxNum:1, openAccessTypes:['MINIAPP','PUBLIC']};

test('miniapp access works with or without public access, in either order', () => {
  for (const openAccessTypes of [['MINIAPP'], ['MINIAPP','PUBLIC'], ['PUBLIC','MINIAPP']]) {
    checkTarget({...config, openAccessTypes:Object.freeze(openAccessTypes)}, target);
  }
});

test('missing miniapp access, malformed lists and extra access types block deployment', () => {
  for (const openAccessTypes of [undefined, null, 'MINIAPP', [], ['PUBLIC'], ['MINIAPP','UNKNOWN'],
    ['MINIAPP','MINIAPP'], ['MINIAPP','PUBLIC','PUBLIC'], ['MINIAPP','PUBLIC','UNKNOWN']]) {
    assert.throws(() => checkTarget({...config, openAccessTypes}, target), /Unexpected service or access settings/);
  }
});

test('public access keeps the single-instance, environment and service checks', () => {
  for (const patch of [{maxNum:2}, {envId:'other'}, {serverName:'other'}]) {
    assert.throws(() => checkTarget({...config,...patch}, target));
  }
});

test('old, unready and partially deployed versions do not unlock upload', () => {
  const live = {remark:'ci-current', status:'normal', flowRatio:100};
  assert.ok(serving([live], 'ci-current'));
  assert.equal(serving([{...live, remark:'old'}, {...live, status:'building'},
    {...live, flowRatio:50}], 'ci-current'), false);
});

test('preflight never uploads, upload keeps robot 1 and identifies the commit', async () => {
  const calls = [];
  const ci = {Project:class {}, getCompiledResult:o=>calls.push(['compile',o]), upload:o=>calls.push(['upload',o])};
  const env = {WX_APP_ID:'wx0123456789abcdef', WX_UPLOAD_KEY:'test-only', OUT:'/tmp/test',
    GITHUB_RUN_NUMBER:'7', GITHUB_SHA:'abcdef1234567890'};
  await run(ci, 'compile', env);
  await assert.rejects(run(ci, 'upload', {...env,WX_UPLOAD_KEY:''}));
  await run(ci, 'upload', env);
  assert.deepEqual(calls.map(([mode,o])=>[mode,o.version,o.robot,o.desc]), [
    ['compile','0.5.7',1,'develop abcdef1234'], ['upload','0.5.7',1,'develop abcdef1234']
  ]);
});
