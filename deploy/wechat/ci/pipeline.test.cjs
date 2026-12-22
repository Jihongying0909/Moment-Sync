const {test} = require('node:test');
const assert = require('node:assert/strict');
const {checkTarget, serving} = require('./cloud.cjs');
const {run} = require('./miniapp.cjs');

test('only the expected single-instance, miniapp-only target is accepted', () => {
  const target = {envId:'test-env', serverName:'test-service'};
  const config = {...target, maxNum:1, openAccessTypes:['MINIAPP']};
  checkTarget(config, target);
  for (const patch of [{maxNum:2}, {envId:'other'}, {openAccessTypes:['MINIAPP','PUBLIC']}]) {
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
