// Keep canonical URLs in messages/forms. Resolve only at the image display boundary.
const ref = /^(?:http:\/\/(?:127\.0\.0\.1|localhost):8080)?\/api\/files\/(images|assets)\/([0-9a-f-]{36}\.(?:jpg|png))(\?ticket=[A-Za-z0-9._-]+)?$/;
const files = new Map();
let epoch = 0;
let serial = 0;
function invoke(api, method, options) {
  return new Promise((resolve, reject) => api[method](Object.assign({}, options, {success:resolve, fail:reject})));
}
async function encode(api, path) {
  const fs = api.getFileSystemManager();
  let filePath = path;
  const size = async () => (await invoke(fs, 'getFileInfo', { filePath })).size;
  const info = await invoke(api, 'getImageInfo', {src:path});
  if (await size() > 768 * 1024 || info.width * info.height > 12000000 || !/^(jpeg|jpg|png)$/i.test(info.type || '')) {
    for (const width of [1600, 1024, 640]) {
      const compressedWidth = Math.max(1, Math.round(info.width * Math.min(1, width/Math.max(info.width,info.height))));
      const tmp = await invoke(api, 'compressImage', {src:path,quality:78,compressedWidth});
      filePath = tmp.tempFilePath;
      if (await size() <= 768 * 1024) break;
    }
  }
  if (await size() > 3 * 1024 * 1024) throw new Error('请换一张小于 3 MB 的图片');
  return (await invoke(fs, 'readFile', {filePath, encoding:'base64'})).data;
}

function clear() {
  epoch++;
  files.clear();
  if (typeof wx === 'undefined' || !wx.env || !wx.getFileSystemManager) return;
  const fs=wx.getFileSystemManager();
  const dirPath=wx.env.USER_DATA_PATH;
  try {
    fs.readdirSync(dirPath).filter(n=>/^moment-img-\d+-\d+\.(jpg|png)$/.test(n)).forEach(n=>{
      fs.unlink({filePath:dirPath+'/'+n,fail(){}});
    });
  } catch (_) {}
}

async function download(s, match, generation, preview) {
  const path='/cloud-images/'+match[1]+'/'+match[2]+(match[3]||'');
  const parts=[];
  for(let part=0;part<22;part++) {
    if (epoch!==generation) throw Error('账号已切换');
    const chunk=await s.http.request({path:path+(match[3]?'&':'?')+'part='+part+(preview?'&preview=true':''),timeout:30000});
    if(!chunk || !chunk.base64 || epoch!==generation) throw Error('无法读取图片');
    parts.push(chunk.base64);
    if(!chunk.more) {
      const filePath=wx.env.USER_DATA_PATH+'/moment-img-'+Date.now()+'-'+(++serial)+match[2].slice(-4);
      const fs=wx.getFileSystemManager();
      await invoke(fs,'writeFile',{filePath,data:parts.join(''),encoding:'base64'});
      if (epoch!==generation) {
        fs.unlink({filePath,fail(){}});
        throw Error('账号已切换');
      }
      return filePath;
    }
  }
  throw Error('图片过大');
}
// Only bundled public illustrations are interchangeable with local files.
function displayUrl(url, env, memoryPage=false) {
  if (typeof url !== 'string') return url;
  const cover = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?\/uploads\/scenery\/(szu-(?:yh-(?:0[1-9]|1[0-8])|lh-(?:0[1-9]|1[0-4])))\.(?:webp|jpg)(?:[?#].*)?$/i.exec(url);
  if (cover && env && env.mode==='cloud') return '/assets/scenery/'+cover[1].toLowerCase()+'.jpg';
  if (cover && memoryPage) return '/modules/memory/covers/'+cover[1].toLowerCase()+'.jpg';
  if (!env) return url;
  if (env.mode==='cloud') {
    const socialDemo=/^\/uploads\/scenery\/(buddy-photo-[\w-]+)\.webp$/.exec(url);
    if (socialDemo) return '/modules/social/demo/'+socialDemo[1]+'.jpg';
    const postDemo=/^\/uploads\/scenery\/(szu-real-[\w-]+)\.webp$/.exec(url);
    if (postDemo) return '/modules/post/demo/'+postDemo[1]+'.jpg';
    const demo=/^\/uploads\/scenery\/((?:avatar|demo-photo|user-photo|spot-inner|postcard-art)-[\w-]+)\.webp$/.exec(url);
    return demo ? '/modules/agent/demo/'+demo[1]+'.jpg' : url;
  }
  if (/^\/(?:uploads\/|api\/files\/)/.test(url) && /^https?:\/\//.test(env.apiBaseUrl||'')) {
    return env.apiBaseUrl.replace(/\/api\/?$/,'').replace(/\/$/,'')+url;
  }
  return url;
}
function resolve(url,preview=false) {
  const app=typeof getApp==='function' && getApp();
  const services=app && app.globalData && app.globalData.services;
  const pages=typeof getCurrentPages==='function' ? getCurrentPages() : [];
  const page=pages[pages.length-1];
  url=displayUrl(url,services && services.env,!!page && String(page.route).startsWith('modules/memory/'));

  const match=ref.exec(url);
  if (!match || !services) return Promise.resolve(url);
  const s=services;
  if(s.env.mode!=='cloud')return Promise.resolve(url);
  if(preview===true)url+='#feed-preview';
  if(!s.auth.isAuthenticated())return Promise.reject(Error('请先登录'));
  if(!files.has(url)) {
    const job=download(s,match,epoch,preview===true).catch(e=>{
      if(files.get(url)===job)files.delete(url);
      throw e;
    });
    files.set(url,job);
    if(files.size>48){
      const key=files.keys().next().value;
      files.get(key).then(filePath=>wx.getFileSystemManager().unlink({filePath,fail(){}})).catch(()=>{});
      files.delete(key);
    }
  }
  return files.get(url);
}
function preview(options) {
  if(!options.urls.some(u=>ref.test(u)||/^\/uploads\//.test(u))) return wx.previewImage(options);
  const i=options.urls.indexOf(options.current);
  return Promise.all(options.urls.map(resolve)).then(urls=>wx.previewImage({urls,current:urls[i]||urls[0]}))
    .catch(()=>wx.showToast({title:'图片暂不可用，请刷新重试',icon:'none'}));
}
module.exports={encode,clear,resolve,preview,displayUrl};
