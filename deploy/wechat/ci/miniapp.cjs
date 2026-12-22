'use strict';
const path = require('node:path');

async function run(ci, mode, env) {
  const {WX_UPLOAD_KEY, WX_APP_ID, GITHUB_RUN_NUMBER, GITHUB_SHA, OUT} = env;
  if (!WX_UPLOAD_KEY || !WX_APP_ID || !GITHUB_RUN_NUMBER || !GITHUB_SHA) throw Error('Missing CI configuration');
  const project = new ci.Project({
    appid: WX_APP_ID,
    type: 'miniProgram',
    projectPath: path.join(OUT, 'miniapp'),
    privateKey: WX_UPLOAD_KEY,
    ignores: ['node_modules/**/*']
  });
  const options = {
    project,
    version: '0.5.' + GITHUB_RUN_NUMBER,
    desc: 'develop ' + GITHUB_SHA.slice(0, 10),
    robot: 1,
    setting: {es6:true, minify:true, autoPrefixWXSS:true},
    onProgressUpdate() {}
  };
  if (mode === 'compile') return ci.getCompiledResult(options);
  if (mode === 'upload') return ci.upload(options);
  throw Error('Unknown miniapp operation');
}

if (require.main === module) {
  run(require('miniprogram-ci'), process.argv[2], process.env)
    .then(() => process.exit(0), () => process.exit(1));
}
module.exports = {run};
