'use strict';
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {setTimeout: sleep} = require('node:timers/promises');

function checkTarget(config, target, previousAccess) {
  const access = config.openAccessTypes;
  const validAccess = Array.isArray(access) && access.includes('MINIAPP') &&
    (access.length === 1 || (access.length === 2 && access.includes('PUBLIC')));
  if (config.envId !== target.envId || config.serverName !== target.serverName ||
      config.minNum !== 0 || config.maxNum !== 1 || !validAccess) {
    throw Error('Unexpected service or access settings');
  }
  if (previousAccess && previousAccess.includes('PUBLIC') !== access.includes('PUBLIC')) {
    throw Error('Public access changed during rollout');
  }
}

function serving(versions, remark) {
  return versions.some(v => v.remark === remark && v.status === 'normal' && v.flowRatio === 100);
}

async function deploy() {
  const {WX_APP_ID, WX_ENV_ID, WX_SERVICE, WX_CLOUD_KEY, OUT, GITHUB_SHA, GITHUB_RUN_ID} = process.env;
  if (!WX_CLOUD_KEY || !GITHUB_RUN_ID || !GITHUB_SHA) throw Error('Missing CI configuration');
  const target = {envId: WX_ENV_ID, serverName: WX_SERVICE};
  const remark = 'ci-' + GITHUB_SHA.slice(0, 10) + '-' + GITHUB_RUN_ID;

  // Bind the CLI login to a fresh home. Keep the private key out of command arguments.
  const fs = require('node:fs');
  const home = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP, 'wxcloud-'));
  process.env.HOME = home;
  process.umask(0o077);
  try {
    const auth = require('@wxcloud/cli/lib/utils/auth');
    if (!await auth.checkLoginState(WX_APP_ID, WX_CLOUD_KEY)) throw Error('Cloud login failed');
    await auth.writeLoginState(WX_APP_ID, WX_CLOUD_KEY);
    delete process.env.WX_CLOUD_KEY;
    await require('@wxcloud/cli/lib/hooks/init').default();
    require('@wxcloud/cli/lib/api/common').setApiCommonParameters({region:'ap-shanghai'});
    const {CloudAPI} = require('@wxcloud/core');
    const {serviceBaseConfig} = await CloudAPI.tcbDescribeServiceBaseConfig(target);
    checkTarget(serviceBaseConfig, target);
    const ready = async () => {
      const {versionItems} = await CloudAPI.tcbDescribeCloudBaseRunServer({...target, offset:0, limit:10});
      if (!serving(versionItems, remark)) return false;
      // Do not upload the miniapp if access or scaling changed during rollout.
      const current = await CloudAPI.tcbDescribeServiceBaseConfig(target);
      checkTarget(current.serviceBaseConfig, target, serviceBaseConfig.openAccessTypes);
      return true;
    };
    // Re-running after an upload failure should reuse the already active backend.
    if (await ready()) return;
    execFileSync(path.join(__dirname, 'node_modules/.bin/wxcloud'), [
      'run:deploy', './service', '--envId', WX_ENV_ID, '--serviceName', WX_SERVICE,
      '--region', 'ap-shanghai', '--targetDir', '.', '--dockerfile', 'Dockerfile',
      '--containerPort', '8080', '--remark', remark, '--noConfirm', '--detach'
    ], {cwd:OUT, stdio:'ignore', timeout:180000});
    for (let n = 0; n < 60; n++) {
      await sleep(10000);
      if (await ready()) return;
    }
    throw Error('New version did not take over traffic');
  } finally {
    fs.rmSync(home, {recursive:true, force:true});
  }
}

if (require.main === module) deploy().catch(() => {
  console.error('Cloud rollout unconfirmed. Check the service settings and deployment task in WeChat.');
  process.exitCode = 1;
});
module.exports = {checkTarget, serving};
