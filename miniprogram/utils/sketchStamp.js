/**
 * 拾光同频（Moment Sync）小程序 Canvas 2D 钢笔速写淡彩 + 邮票齿孔明信片绘制工具
 * 放置路径建议：miniprogram/utils/sketchStamp.js
 *
 * 使用示例：
 *   const { renderPostcard } = require('../../utils/sketchStamp');
 *   const tempFilePath = await renderPostcard(this, '#postcardCanvas', {
 *     imagePath: localOrRemotePhotoUrl,
 *     mode: 'sketch', // 'original' | 'sketch'
 *     spotName: '杜鹃山落羽杉',
 *     campusName: '粤海校区',
 *     stampLabel: '杉红',
 *     blessingText: '十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。',
 *     dateText: '2026.12.06' // 可省略，默认使用当天日期
 *   });
 */

const PALETTE = {
  bg: '#f7f3e8',
  paper: '#fffdf6',
  ink: '#302d28',
  border: '#4d5146',
  muted: '#6c6c61',
  marker: '#f2e4ad',
  stampRed: '#8c3b28',
  shadow: '#d8decf'
};

function resolveServerOrigin(customApiBaseUrl) {
  let base = customApiBaseUrl || '';
  if (!base) {
    try {
      const { resolveEnv } = require('../config/env');
      base = resolveEnv().apiBaseUrl || '';
    } catch (_) {
      base = 'http://localhost:8080/api';
    }
  }
  return String(base).trim().replace(/\/+$/, '').replace(/\/api$/i, '') || 'http://localhost:8080';
}

function getLocalImagePath(src, customApiBaseUrl) {
  return new Promise((resolve, reject) => {
    if (!src) return reject(new Error('缺少图片路径'));
    let normalized = String(src).trim();
    // 兼容小程序相册/拍照临时路径（wxfile:// 或 http://tmp/）直接返回或走 getImageInfo
    if (/^wxfile:\/\//i.test(normalized)) {
      return resolve(normalized);
    }
    // 兼容后端返回的以 / 开头的相对路径（如 /uploads/scenery/szu-yh-03.webp 或 /api/files/images/xxx.jpg）
    if (normalized.startsWith('/assets/scenery/') || normalized.startsWith('/modules/scenery/maps/')) return resolve(normalized);
    if (normalized.startsWith('/')) {
      normalized = `${resolveServerOrigin(customApiBaseUrl)}${normalized}`;
    }
    if (!/^https?:\/\//i.test(normalized)) {
      return resolve(normalized);
    }
    if (/^https?:\/\/tmp\//i.test(normalized)) {
      return resolve(normalized);
    }
    wx.getImageInfo({
      src: normalized,
      success: (res) => resolve(res.path),
      fail: reject
    });
  });
}

function loadCanvasImage(canvas, localPath) {
  return new Promise((resolve, reject) => {
    const img = canvas.createImage();
    const timer = setTimeout(() => reject(new Error('图片加载超时，请检查图片域名与网络')), 15000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error('图片加载失败，请检查格式或下载域名')); };
    img.src = localPath;
  });
}

function formatDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

/**
 * 钢笔速写淡彩像素滤镜：低饱和水彩化 + 3x3 Sobel 墨线勾边 + 暖米纸纹
 */
function applyPenSketchWatercolor(ctx, x, y, w, h) {
  const imgData = ctx.getImageData(x, y, w, h);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;
  const gray = new Float32Array(w * h);

  // 1. 计算灰度图用于边缘检测，同时做淡彩低饱和 + 暖米纸色融合
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const r = src[idx];
    const g = src[idx + 1];
    const b = src[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;

    // 降低饱和度 30%，轻微提亮，并叠入 14% 暖米纸色 (#f7f3e8 = 247, 243, 232)
    let nr = lum + (r - lum) * 0.72;
    let ng = lum + (g - lum) * 0.72;
    let nb = lum + (b - lum) * 0.72;

    nr = Math.min(255, nr * 1.04) * 0.86 + 247 * 0.14;
    ng = Math.min(255, ng * 1.04) * 0.86 + 243 * 0.14;
    nb = Math.min(255, nb * 1.03) * 0.86 + 232 * 0.14;

    // 轻微暖米纸纹颗粒
    const grain = ((i * 2654435761) % 13) - 6;
    dst[idx] = Math.max(0, Math.min(255, nr + grain * 0.6));
    dst[idx + 1] = Math.max(0, Math.min(255, ng + grain * 0.6));
    dst[idx + 2] = Math.max(0, Math.min(255, nb + grain * 0.6));
  }

  // 2. 3x3 Sobel 边缘检测，叠加深炭褐钢笔墨线 (#302d28 = 48, 45, 40)
  for (let py = 1; py < h - 1; py++) {
    for (let px = 1; px < w - 1; px++) {
      const i = py * w + px;
      const gx =
        -gray[i - w - 1] + gray[i - w + 1] -
        2 * gray[i - 1] + 2 * gray[i + 1] -
        gray[i + w - 1] + gray[i + w + 1];
      const gy =
        -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] +
        gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      const mag = Math.sqrt(gx * gx + gy * gy);

      if (mag > 68) {
        const inkAlpha = Math.min(0.68, (mag - 68) / 220);
        const idx = i * 4;
        dst[idx] = dst[idx] * (1 - inkAlpha) + 48 * inkAlpha;
        dst[idx + 1] = dst[idx + 1] * (1 - inkAlpha) + 45 * inkAlpha;
        dst[idx + 2] = dst[idx + 2] * (1 - inkAlpha) + 40 * inkAlpha;
      }
    }
  }

  ctx.putImageData(imgData, x, y);
}

/**
 * 绘制四周邮票齿孔白边卡片
 */
function drawStampPerforatedCard(ctx, x, y, w, h) {
  ctx.save();
  // 硬边手账阴影
  ctx.fillStyle = PALETTE.shadow;
  ctx.fillRect(x + 5, y + 6, w, h);

  // 米白邮票纸底
  ctx.fillStyle = PALETTE.paper;
  ctx.fillRect(x, y, w, h);

  // 用底色半圆在四边打出邮票齿孔效果
  const r = 4;
  const step = 13;
  ctx.fillStyle = PALETTE.bg;
  for (let px = x + step; px < x + w - r; px += step) {
    ctx.beginPath();
    ctx.arc(px, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, y + h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let py = y + step; py < y + h - r; py += step) {
    ctx.beginPath();
    ctx.arc(x, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 细墨线内框
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
  ctx.restore();
}

/**
 * 绘制右下角复古双圈邮政日戳
 */
function drawPostmark(ctx, cx, cy, stampLabel, dateText) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.18);
  ctx.strokeStyle = PALETTE.stampRed;
  ctx.fillStyle = PALETTE.stampRed;
  ctx.globalAlpha = 0.86;

  // 外圈与内圈
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 23, 0, Math.PI * 2);
  ctx.stroke();

  // 中间日期横带
  ctx.beginPath();
  ctx.moveTo(-22, -7);
  ctx.lineTo(22, -7);
  ctx.moveTo(-22, 8);
  ctx.lineTo(22, 8);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 9px sans-serif';
  ctx.fillText('SZU · 拾光', 0, -14);

  ctx.font = 'bold 11px sans-serif';
  ctx.fillText(stampLabel || '荔园', 0, 1);

  ctx.font = '8px sans-serif';
  ctx.fillText(dateText || formatDate(), 0, 15);
  ctx.restore();
}

/**
 * 自动换行绘制中文寄语（最多 3 行）
 */
function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const chars = Array.from(String(text || '').trim());
  const lines = [];
  let line = '';
  for (const char of chars) {
    const candidate = line + char;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = char;
      if (lines.length >= maxLines) break;
    } else {
      line = candidate;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  const consumed = lines.join('').length;
  if (consumed < chars.length && lines.length) {
    let last = lines.length - 1;
    while (lines[last] && ctx.measureText(`${lines[last]}…`).width > maxWidth) {
      lines[last] = Array.from(lines[last]).slice(0, -1).join('');
    }
    lines[last] += '…';
  }
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
}

/**
 * 主入口：渲染 3:4 竖版深大实拍手账明信片并导出临时图片路径
 */
async function renderPostcard(pageInstance, canvasSelector, options) {
  const {
    imagePath,
    apiBaseUrl = '',
    mode = 'sketch',
    spotName = '深大风物',
    campusName = '粤海校区',
    stampLabel = '荔园',
    blessingText = '',
    dateText = formatDate()
  } = options;

  const localPhoto = await getLocalImagePath(imagePath, apiBaseUrl);

  const canvasNode = await new Promise((resolve, reject) => {
    const query = pageInstance && typeof pageInstance.createSelectorQuery === 'function'
      ? pageInstance.createSelectorQuery()
      : wx.createSelectorQuery().in(pageInstance);
    query
      .select(canvasSelector)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (res && res[0] && res[0].node) resolve(res[0]);
        else reject(new Error('未找到 Canvas 节点：' + canvasSelector));
      });
  });

  const canvas = canvasNode.node;
  const ctx = canvas.getContext('2d');
  const width = 300;
  const height = 400;
  const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  // 1. 暖米纸底
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, width, height);

  // 2. 邮票齿孔卡片外框
  drawStampPerforatedCard(ctx, 14, 14, width - 28, height - 28);

  // 3. 居中裁剪绘制用户实拍照片到画面区 (30, 30, 240, 226)
  const photoX = 30;
  const photoY = 30;
  const photoW = 240;
  const photoH = 226;
  const img = await loadCanvasImage(canvas, localPhoto);
  const imgRatio = img.width / img.height;
  const boxRatio = photoW / photoH;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, photoX, photoY, photoW, photoH);

  // 4. 若选中“钢笔淡彩”模式，对照片区像素跑钢笔速写淡彩滤镜
  if (mode === 'sketch') {
    try {
      applyPenSketchWatercolor(
        ctx,
        Math.round(photoX * dpr),
        Math.round(photoY * dpr),
        Math.round(photoW * dpr),
        Math.round(photoH * dpr)
      );
    } catch (_) {
      // 部分低端机/基础库不支持大块 getImageData；保留原图继续生成，避免演示中断。
    }
  }

  // 照片细墨描边
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(photoX, photoY, photoW, photoH);

  // 5. 荧光笔暖黄地标标题条 + 校区副标题
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  const titleWidth = Math.min(174, Math.max(82, ctx.measureText(spotName).width + 12));
  ctx.fillStyle = PALETTE.marker;
  ctx.fillRect(30, 270, titleWidth, 12);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(spotName, 32, 280);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = '10px sans-serif';
  ctx.fillText(`深圳大学 · ${campusName}`, 32, 298);

  // 6. 寄语正文（自动换行，避开右下角日戳）
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '11px sans-serif';
  drawWrappedText(ctx, blessingText, 32, 320, 154, 17, 3);

  // 7. 右下角复古邮政日戳
  drawPostmark(ctx, 236, 336, stampLabel, dateText);

  // 8. 导出 JPG 临时路径供上传或保存相册
  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas,
      fileType: 'jpg',
      quality: 0.92,
      success: (res) => resolve(res.tempFilePath),
      fail: reject
    });
  });
}

/**
 * 一键保存合成好的明信片到手机相册（自动处理首次授权与拒绝授权后的设置页引导）
 */
function savePostcardToAlbum(tempFilePath) {
  return new Promise((resolve, reject) => {
    if (!tempFilePath) return reject(new Error('缺少待保存的明信片临时路径'));
    wx.saveImageToPhotosAlbum({
      filePath: tempFilePath,
      success: () => {
        wx.showToast({ title: '已保存到手机相册', icon: 'success' });
        resolve(true);
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (msg.includes('auth deny') || msg.includes('authorize:fail') || msg.includes('auth denied')) {
          wx.showModal({
            title: '需要相册保存权限',
            content: '请在设置中开启「添加到相册」权限，以便保存手账明信片。',
            confirmText: '去开启',
            success: (modalRes) => {
              if (modalRes.confirm) {
                wx.openSetting();
              }
            }
          });
        } else if (!msg.includes('cancel')) {
          wx.showToast({ title: '保存失败，请稍后重试', icon: 'none' });
        }
        reject(err);
      }
    });
  });
}

module.exports = {
  renderPostcard,
  savePostcardToAlbum,
  formatDate,
  drawWrappedText,
  PALETTE
};
