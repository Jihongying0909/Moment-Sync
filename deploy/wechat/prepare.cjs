'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const assets = ['map-lihu.jpg', 'map-yuehai.jpg'];
for (const [campus, count] of [['lh', 14], ['yh', 18]]) {
  for (let n = 1; n <= count; n++) {
    assets.push('szu-' + campus + '-' + String(n).padStart(2, '0') + '.webp');
  }
}

function copy(from, to) {
  if (!fs.lstatSync(from).isFile()) throw Error('Expected a regular file: ' + from);
  fs.mkdirSync(path.dirname(to), {recursive: true});
  fs.copyFileSync(from, to);
}

function prepareMiniapp(out, config) {
  const {WX_APP_ID: appid, WX_ENV_ID: env, WX_SERVICE: service} = config;
  if (!/^wx[a-f0-9]{16}$/.test(appid || '') || !/^[a-z][a-z0-9-]+$/.test(env || '') ||
      !/^[a-z][a-z0-9-]+$/.test(service || '')) throw Error('Invalid WeChat app, environment or service');
  const mini = path.join(out, 'miniapp');
  fs.mkdirSync(mini);
  fs.cpSync(path.join(root, 'miniprogram'), mini, {
    recursive: true,
    filter(file) {
      const name = path.basename(file);
      if (file === path.join(root, 'miniprogram', 'modules/memory/covers')) return false;
      if (name.startsWith('.') || ['tests','node_modules','project.private.config.json'].includes(name)) return false;
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) throw Error('Unexpected symlink');
      return stat.isDirectory() || file === path.join(root, 'miniprogram/modules/memory/afternoon.mp3') || /\.(?:js|json|wxml|wxss|wxs|png|jpe?g|gif|svg|webp)$/i.test(name);
    }
  });
  for (const name of assets) {
    if (name.endsWith('.webp')) {
      const jpg = name.replace('.webp', '.jpg');
      copy(path.join(__dirname, 'covers', jpg), path.join(mini, 'assets/scenery', jpg));
    } else {
      copy(path.join(root, 'uploads/scenery', name), path.join(mini, 'modules/scenery/maps', name));
    }
  }
  const demoDir = path.join(__dirname, 'demo');
  if (fs.existsSync(demoDir)) {
    for (const jpg of fs.readdirSync(demoDir)) {
      // 仅将演示头像放入主包 assets/demo/（~70KB，全站 0ms 秒开、避免主包跨分包读 modules/agent 裂图）；
      // 其余演示大图统一放入后端 service/uploads/scenery-mini/ 走云端微批与手机本地持久化缓存。
      if (/^avatar-[\w-]+\.jpg$/i.test(jpg)) {
        copy(path.join(demoDir, jpg), path.join(mini, 'assets/demo', jpg));
      }
    }
  }
  const socialDemoDir = path.join(__dirname, 'social-demo');
  if (fs.existsSync(socialDemoDir)) {
    for (const jpg of fs.readdirSync(socialDemoDir)) {
      if (/^buddy-photo-[\w-]+\.jpg$/i.test(jpg)) {
        copy(path.join(socialDemoDir, jpg), path.join(mini, 'modules/social/demo', jpg));
      }
    }
  }
  const file = path.join(mini, 'project.config.json');
  const project = JSON.parse(fs.readFileSync(file, 'utf8'));
  project.appid = appid;
  Object.assign(project.setting, {urlCheck:true, uploadWithSourceMap:false,
    ignoreUploadUnusedFiles:false, ignoreDevUnusedFiles:false});
  project.packOptions.include = [
    {type:'folder',value:'assets/scenery'},
    {type:'folder',value:'assets/demo'},
    {type:'folder',value:'modules/scenery/maps'},
    {type:'folder',value:'modules/social/demo'},
    {type:'file',value:'modules/memory/afternoon.mp3'}
  ];
  fs.writeFileSync(file, JSON.stringify(project, null, 2));
  fs.writeFileSync(path.join(mini, 'config/release.js'), 'module.exports = ' + JSON.stringify({env, service}) + ';\n');
  return mini;
}

function validateOrigin(config) {
  const origin = config.WX_ORIGIN || '';
  const prefix = 'https://' + config.WX_SERVICE + '-' + config.WX_ENV_ID + '-';
  if (!origin.startsWith(prefix) || !/^\d+\.ap-shanghai\.run\.wxcloudrun\.com$/.test(origin.slice(prefix.length))) {
    throw Error('Expected the exact Shanghai miniapp gateway HTTPS origin without a trailing slash');
  }
  return origin;
}

function prepareService(out, config) {
  const origin = validateOrigin(config);
  const target = path.join(root, 'backend/target');
  const jars = fs.readdirSync(target).filter(f => /^moment-sync-backend-.*\.jar$/.test(f));
  if (jars.length !== 1) throw Error('Run mvn clean package first');
  const service = path.join(out, 'service');
  fs.mkdirSync(service);
  copy(path.join(target, jars[0]), path.join(service, 'app.jar'));
  copy(path.join(__dirname, 'start.sh'), path.join(service, 'start.sh'));
  const template = fs.readFileSync(path.join(__dirname, 'Dockerfile'), 'utf8');
  fs.writeFileSync(path.join(service, 'Dockerfile'), template.replace('__WX_ORIGIN__', origin));
  for (const name of assets) {
    copy(path.join(root, 'uploads/scenery', name), path.join(service, 'uploads/scenery', name));
  }
  for (const f of fs.readdirSync(path.join(root, 'uploads/scenery'))) {
    if (/^(?:avatar|demo-photo|user-photo|spot-inner|postcard-art|buddy-photo|szu-real)-[\w-]+\.(?:webp|jpe?g|png)$/i.test(f)) {
      copy(path.join(root, 'uploads/scenery', f), path.join(service, 'uploads/scenery', f));
    }
  }
  for (const sub of ['covers', 'demo', 'social-demo', 'post-demo']) {
    const dir = path.join(__dirname, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (/^[a-z0-9][a-z0-9_-]*\.jpg$/i.test(f)) {
        copy(path.join(dir, f), path.join(service, 'uploads/scenery-mini', f));
      }
    }
  }
}

if (require.main === module) {
  const out = path.resolve(process.argv[2]);
  fs.mkdirSync(out);
  prepareMiniapp(out, process.env);
  prepareService(out, process.env);
}
module.exports = {prepareMiniapp, prepareService, validateOrigin};
