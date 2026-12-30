// 第三周「校园风物集章册 × 实拍明信片工坊」前端统一服务层与纯函数模型。
// 严格对齐 docs/Moment-Sync第三周校园风物功能开发与前后端分工手册.md 第 3 节契约：
// - 全链路 BIGINT ID 保持字符串；
// - 云联调版随包提供固定的地图与点位封面。
// - 不硬编码假数据，所有数据均走统一 http 网关。

const CAMPUSES = Object.freeze([
  { key: 'YUEHAI', label: '粤海校区', shortLabel: '粤海' },
  { key: 'LIHU', label: '丽湖校区', shortLabel: '丽湖' }
]);

const CATEGORIES = Object.freeze([
  { key: '', label: '全部风物' },
  { key: 'FLORA', label: '花木四时' },
  { key: 'ARCHITECTURE', label: '建筑光影' },
  { key: 'LIFESTYLE', label: '校园烟火' }
]);

const CAMPUS_LABELS = Object.freeze({
  YUEHAI: '粤海校区',
  LIHU: '丽湖校区'
});

const CATEGORY_LABELS = Object.freeze({
  FLORA: '花木四时',
  ARCHITECTURE: '建筑光影',
  LIFESTYLE: '校园烟火'
});

const MAP_RELATIVE_PATHS = Object.freeze({
  YUEHAI: '/uploads/scenery/map-yuehai.jpg',
  LIHU: '/uploads/scenery/map-lihu.jpg'
});

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}

function parseId(value) {
  const text = cleanText(value);
  return /^[1-9]\d*$/.test(text) ? text : '';
}

function toNonNegativeInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function clampPercent(value, fallback = 50) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(4, Math.min(96, Math.round(n * 10) / 10));
}

function resolveOrigin(apiBaseUrl) {
  const clean = cleanText(apiBaseUrl).replace(/\/+$/, '');
  if (!clean) return 'http://localhost:8080';
  return clean.replace(/\/api$/i, '') || 'http://localhost:8080';
}

function resolveAssetUrl(rawUrl, apiBaseUrl) {
  const src = cleanText(rawUrl);
  if (!src) return '';
  if (apiBaseUrl === '/api') {
    const file = src.split('/').pop();
    if (/^map-(lihu|yuehai)\.jpg$/.test(file)) return '/modules/scenery/maps/' + file;
    if (/^szu-(lh|yh)-\d{2}\.webp$/.test(file)) return '/assets/scenery/' + file.slice(0, -5) + '.jpg';
    if (/^buddy-photo-[\w-]+\.webp$/.test(file)) return '/modules/social/demo/' + file.slice(0, -5) + '.jpg';
    if (/^szu-real-[\w-]+\.webp$/.test(file)) return '/modules/post/demo/' + file.slice(0, -5) + '.jpg';
    if (/^(?:avatar|demo-photo|user-photo|spot-inner|postcard-art)-[\w-]+\.webp$/.test(file)) return '/modules/agent/demo/' + file.slice(0, -5) + '.jpg';
  }
  if (/^(https?:\/\/|wxfile:\/\/|data:)/i.test(src)) return src;
  if (src.startsWith('/')) {
    return `${resolveOrigin(apiBaseUrl)}${src}`;
  }
  return `${resolveOrigin(apiBaseUrl)}/${src}`;
}

function parseBloomMonths(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch (_) {
      list = raw.split(/[,，\s]+/);
    }
  }
  const seen = new Set();
  const months = [];
  for (const item of list) {
    const m = Number(item);
    if (Number.isInteger(m) && m >= 1 && m <= 12 && !seen.has(m)) {
      seen.add(m);
      months.push(m);
    }
  }
  return months;
}

function formatBloomText(months) {
  if (!Array.isArray(months) || months.length === 0 || months.length >= 12) {
    return '全年皆宜';
  }
  return `${months.join('、')} 月当令`;
}

function parseQuotes(raw) {
  if (Array.isArray(raw)) {
    return raw.map(cleanText).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(cleanText).filter(Boolean);
    } catch (_) {
      return [cleanText(raw)].filter(Boolean);
    }
  }
  return [];
}

function normalizeSpot(raw, apiBaseUrl = '', currentMonth = new Date().getMonth() + 1) {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.spotId ?? raw.spot_id);
  const campusRaw = cleanText(raw.campus).toUpperCase();
  const campus = campusRaw === 'LIHU' ? 'LIHU' : 'YUEHAI';
  const categoryRaw = cleanText(raw.category).toUpperCase();
  const category = CATEGORY_LABELS[categoryRaw] ? categoryRaw : 'FLORA';
  const bloomMonths = parseBloomMonths(raw.bloomMonths ?? raw.bloom_months ?? raw.bloomMonthsJson ?? raw.bloom_months_json);
  const inSeason = raw.inSeason !== undefined
    ? Boolean(raw.inSeason)
    : (raw.in_season !== undefined ? Boolean(raw.in_season) : bloomMonths.includes(currentMonth));

  return {
    id,
    code: cleanText(raw.code),
    name: cleanText(raw.name) || '深大风物',
    campus,
    campusName: CAMPUS_LABELS[campus],
    locationHint: cleanText(raw.locationHint ?? raw.location_hint),
    category,
    categoryLabel: CATEGORY_LABELS[category],
    bloomMonths,
    bloomText: formatBloomText(bloomMonths),
    inSeason,
    stampLabel: cleanText(raw.stampLabel ?? raw.stamp_label) || '荔园',
    mapX: clampPercent(raw.mapX ?? raw.map_x, 50),
    mapY: clampPercent(raw.mapY ?? raw.map_y, 50),
    coverUrl: resolveAssetUrl(raw.coverUrl ?? raw.cover_url, apiBaseUrl),
    description: cleanText(raw.description),
    photoTip: cleanText(raw.photoTip ?? raw.photo_tip),
    stamped: Boolean(raw.stamped ?? raw.isStamped),
    stampedAt: cleanText(raw.stampedAt ?? raw.stamped_at),
    wished: Boolean(raw.wished ?? raw.isWished),
    stampUserCount: toNonNegativeInt(raw.stampUserCount ?? raw.stamp_user_count),
    wishUserCount: toNonNegativeInt(raw.wishUserCount ?? raw.wish_user_count),
    postcardCount: toNonNegativeInt(raw.postcardCount ?? raw.postcard_count),
    fallbackQuotes: parseQuotes(raw.fallbackQuotes ?? raw.fallback_quotes ?? raw.fallbackQuotesJson ?? raw.fallback_quotes_json)
  };
}

function layoutMapPins(items = []) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const positioned = items.map((item) => Object.assign({}, item, {
    renderX: item.mapX,
    renderY: item.mapY
  }));

  // 同校区近距图钉轻量避让（保持原始 mapX/mapY 不变，仅计算展示坐标 renderX/renderY）
  const MIN_DX = 13.5;
  const MIN_DY = 6.8;
  for (let pass = 0; pass < 8; pass += 1) {
    let moved = false;
    for (let i = 0; i < positioned.length; i += 1) {
      for (let j = i + 1; j < positioned.length; j += 1) {
        const a = positioned[i];
        const b = positioned[j];
        if (a.campus !== b.campus) continue;
        const dx = b.renderX - a.renderX;
        const dy = b.renderY - a.renderY;
        if (Math.abs(dx) < MIN_DX && Math.abs(dy) < MIN_DY) {
          const signY = dy === 0 ? 1 : Math.sign(dy);
          const signX = dx === 0 ? (signY >= 0 ? -1 : 1) : Math.sign(dx);
          const pushY = (MIN_DY - Math.abs(dy)) * 0.55;
          const pushX = Math.abs(dx) < 4 ? 1.8 : (MIN_DX - Math.abs(dx)) * 0.12;
          a.renderY = clampPercent(a.renderY - signY * pushY, a.mapY);
          b.renderY = clampPercent(b.renderY + signY * pushY, b.mapY);
          a.renderX = clampPercent(a.renderX - signX * pushX, a.mapX);
          b.renderX = clampPercent(b.renderX + signX * pushX, b.mapX);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  return positioned.map((item) => Object.assign(item, {
    renderX: Math.round(item.renderX * 10) / 10,
    renderY: Math.round(item.renderY * 10) / 10
  }));
}

function normalizeSpotList(raw, apiBaseUrl = '', currentMonth = new Date().getMonth() + 1) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(raw)
    ? raw
    : (Array.isArray(src.items) ? src.items : (Array.isArray(src.list) ? src.list : []));
  const items = layoutMapPins(list.map((item) => normalizeSpot(item, apiBaseUrl, currentMonth)).filter(Boolean));
  const totalCount = toNonNegativeInt(src.totalCount ?? src.total_count ?? src.total) || items.length;
  const unlockedCount = src.unlockedCount !== undefined
    ? toNonNegativeInt(src.unlockedCount)
    : (src.unlocked_count !== undefined
      ? toNonNegativeInt(src.unlocked_count)
      : items.filter((item) => item.stamped).length);
  const progressPercent = totalCount > 0 ? Math.min(100, Math.round((unlockedCount / totalCount) * 100)) : 0;

  return {
    totalCount,
    unlockedCount,
    progressPercent,
    items
  };
}

function normalizeFeedItem(raw, apiBaseUrl = '') {
  if (!raw || typeof raw !== 'object') return null;
  const itemType = cleanText((raw.itemType ?? raw.item_type) || 'POST').toUpperCase() === 'POSTCARD'
    ? 'POSTCARD'
    : 'POST';
  const id = parseId(raw.id ?? raw.postId ?? raw.postcardId);
  const authorObj = raw.author && typeof raw.author === 'object' ? raw.author : null;
  const authorId = parseId(raw.authorId ?? raw.author_id ?? (authorObj && authorObj.id));
  const authorName = cleanText(raw.authorName ?? raw.author_name ?? (authorObj && authorObj.nickname)) || '深大同学';

  return {
    itemType,
    feedKey: `${itemType}:${id}`,
    id,
    authorId,
    authorName,
    authorInitial: authorName.slice(0, 1),
    authorAvatar: resolveAssetUrl(raw.authorAvatar ?? raw.author_avatar ?? (authorObj && authorObj.avatarUrl), apiBaseUrl),
    coverUrl: resolveAssetUrl(raw.coverUrl ?? raw.cover_url ?? raw.imageUrl ?? raw.image_url, apiBaseUrl),
    caption: cleanText(raw.caption ?? raw.title ?? raw.content),
    blessingText: cleanText(raw.blessingText ?? raw.blessing_text),
    templateCode: cleanText(raw.templateCode ?? raw.template_code),
    visibility: cleanText(raw.visibility || 'PUBLIC').toUpperCase(),
    likeCount: toNonNegativeInt(raw.likeCount ?? raw.like_count),
    commentCount: toNonNegativeInt(raw.commentCount ?? raw.comment_count),
    createdAt: cleanText(raw.createdAt ?? raw.created_at)
  };
}

function normalizeSpotFeed(raw, apiBaseUrl = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(raw)
    ? raw
    : (Array.isArray(src.items) ? src.items : (Array.isArray(src.list) ? src.list : []));
  const items = list.map((item) => normalizeFeedItem(item, apiBaseUrl)).filter(Boolean);
  const page = toNonNegativeInt(src.page) || 1;
  const size = toNonNegativeInt(src.size ?? src.pageSize) || 12;
  const total = toNonNegativeInt(src.total) || items.length;
  return {
    scope: cleanText(src.scope || 'public'),
    page,
    size,
    total,
    hasMore: page * size < total,
    items
  };
}

function normalizePostcard(raw, apiBaseUrl = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.postcardId ?? raw.postcard_id);
  const spotId = parseId(raw.spotId ?? raw.spot_id);
  const campusRaw = cleanText(raw.campus).toUpperCase();
  const campus = campusRaw === 'LIHU' ? 'LIHU' : 'YUEHAI';
  const visibility = cleanText(raw.visibility || 'PUBLIC').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
  const statusRaw = cleanText(raw.status).toUpperCase();
  const status = (statusRaw === 'PENDING' || statusRaw === 'APPROVED' || statusRaw === 'OFFLINE') ? statusRaw : '';

  let statusLabel = '已公开';
  let statusClass = 'status-approved';
  if (status === 'OFFLINE') {
    statusLabel = '已下架';
    statusClass = 'status-offline';
  } else if (visibility === 'PRIVATE') {
    statusLabel = '仅自己可见';
    statusClass = 'status-private';
  } else if (status === 'PENDING') {
    statusLabel = '公开待审';
    statusClass = 'status-pending';
  }

  return {
    id,
    spotId,
    spotName: cleanText(raw.spotName ?? raw.spot_name) || '深大风物',
    campus,
    campusName: CAMPUS_LABELS[campus],
    imageUrl: resolveAssetUrl(raw.imageUrl ?? raw.image_url ?? raw.coverUrl, apiBaseUrl),
    rawImageUrl: cleanText(raw.imageUrl ?? raw.image_url ?? raw.coverUrl),
    blessingText: cleanText(raw.blessingText ?? raw.blessing_text),
    templateCode: cleanText(raw.templateCode ?? raw.template_code) || 'VERTICAL_STAMP_34',
    stampLabel: cleanText(raw.stampLabel ?? raw.stamp_label) || '荔园',
    visibility,
    status,
    statusLabel,
    statusClass,
    createdAt: cleanText(raw.createdAt ?? raw.created_at)
  };
}

function normalizeWishResult(raw, apiBaseUrl = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawUsers = Array.isArray(src.matchedUsers)
    ? src.matchedUsers
    : (Array.isArray(src.matched_users) ? src.matched_users : []);
  const matchedUsers = rawUsers.map((u) => {
    if (!u || typeof u !== 'object') return null;
    const userId = parseId(u.userId ?? u.user_id ?? u.id);
    if (!userId) return null;
    const nickname = cleanText(u.nickname ?? u.username) || `同学 #${userId}`;
    const rawScore = Number(u.similarityScore ?? u.similarity_score ?? u.similarityPercent ?? 0);
    const similarityPercent = rawScore > 0 && rawScore < 1 ? Math.round(rawScore * 100) : Math.round(rawScore);
    return {
      userId,
      nickname,
      initial: nickname.slice(0, 1),
      avatar: resolveAssetUrl(u.avatar ?? u.avatarUrl ?? u.avatar_url, apiBaseUrl),
      similarityPercent: Math.max(0, Math.min(100, similarityPercent))
    };
  }).filter(Boolean);

  return {
    wished: Boolean(src.wished),
    wishUserCount: toNonNegativeInt(src.wishUserCount ?? src.wish_user_count),
    matchedUsers
  };
}

function normalizeBlessingResult(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(src.suggestions)
    ? src.suggestions
    : (Array.isArray(src.items) ? src.items : (Array.isArray(raw) ? raw : []));
  const suggestions = list.map(cleanText).filter(Boolean);
  return {
    suggestions,
    source: cleanText(src.source || 'FALLBACK').toUpperCase()
  };
}

function normalizeSeasonRecommend(raw, apiBaseUrl = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSpots = Array.isArray(src.spots)
    ? src.spots
    : (Array.isArray(src.items) ? src.items : (Array.isArray(src.recommendedSpots) ? src.recommendedSpots : []));
  const spots = rawSpots.map((s) => normalizeSpot(s, apiBaseUrl)).filter(Boolean);
  const rawIds = Array.isArray(src.spotIds) ? src.spotIds : (Array.isArray(src.recommendedSpotIds) ? src.recommendedSpotIds : []);
  const spotIds = rawIds.map(parseId).filter(Boolean);
  if (!spotIds.length && spots.length) {
    spots.forEach((s) => { if (s.id) spotIds.push(s.id); });
  }
  return {
    reply: cleanText(src.reply ?? src.recommendation ?? src.summary ?? src.message) || '为你挑出了当季最出片的深大风物点位：',
    spotIds,
    spots,
    source: cleanText(src.source || 'FALLBACK').toUpperCase()
  };
}

// 严格按手册 3.2 节生成聊天室 POSTCARD 消息 content JSON 字符串
function buildPostcardChatPayload(meta = {}) {
  const today = new Date();
  const fallbackDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const payload = {
    postcardId: parseId(meta.postcardId ?? meta.id),
    spotId: parseId(meta.spotId),
    spotName: cleanText(meta.spotName) || '深大风物',
    campus: cleanText(meta.campus).toUpperCase() === 'LIHU' ? 'LIHU' : 'YUEHAI',
    imageUrl: cleanText(meta.imageUrl),
    blessingText: cleanText(meta.blessingText),
    stampLabel: cleanText(meta.stampLabel) || '荔园',
    sentDate: cleanText(meta.sentDate) || fallbackDate
  };
  return JSON.stringify(payload);
}

function createSceneryService(deps = {}) {
  let http = deps.http || null;
  let env = deps.env || null;

  function bind(options = {}) {
    if (options.http) http = options.http;
    if (options.env) env = options.env;
  }

  function getApiBaseUrl() {
    if (http && typeof http.getBaseUrl === 'function') return http.getBaseUrl();
    if (env && env.apiBaseUrl) return env.apiBaseUrl;
    return 'http://localhost:8080/api';
  }

  function getMapUrl(campus = 'YUEHAI') {
    const key = cleanText(campus).toUpperCase() === 'LIHU' ? 'LIHU' : 'YUEHAI';
    return resolveAssetUrl(MAP_RELATIVE_PATHS[key], getApiBaseUrl());
  }

  function requireHttp() {
    if (!http || typeof http.request !== 'function') {
      const err = new Error('风物服务尚未完成宿主初始化');
      err.code = 'NOT_CONFIGURED';
      throw err;
    }
    return http;
  }

  function listSpots(query = {}) {
    const params = {};
    if (query.campus) params.campus = String(query.campus).toUpperCase();
    if (query.month) params.month = Number(query.month);
    if (query.category) params.category = String(query.category).toUpperCase();
    if (query.inSeasonOnly) params.inSeasonOnly = true;
    return requireHttp()
      .request({ path: '/scenery/spots', method: 'GET', data: params, authRequired: true })
      .then((res) => normalizeSpotList(res, getApiBaseUrl(), query.month ? Number(query.month) : undefined));
  }

  function getSpotDetail(spotId) {
    const id = parseId(spotId);
    if (!id) return Promise.reject(Object.assign(new Error('风物点位 ID 无效'), { code: 'INVALID_ID' }));
    return requireHttp()
      .request({ path: `/scenery/spots/${id}`, method: 'GET', authRequired: true })
      .then((res) => {
        const spot = normalizeSpot(res, getApiBaseUrl());
        if (!spot || !spot.id) throw Object.assign(new Error('风物点位数据异常'), { code: 'INVALID_SPOT' });
        return spot;
      });
  }

  function getSpotFeed(spotId, query = {}) {
    const id = parseId(spotId);
    if (!id) return Promise.reject(Object.assign(new Error('风物点位 ID 无效'), { code: 'INVALID_ID' }));
    const params = {
      scope: query.scope || 'public',
      page: query.page || 1,
      size: query.size || 12
    };
    return requireHttp()
      .request({ path: `/scenery/spots/${id}/feed`, method: 'GET', data: params, authRequired: true })
      .then((res) => normalizeSpotFeed(res, getApiBaseUrl()));
  }

  function toggleWish(spotId, nextWished, targetMonth) {
    const id = parseId(spotId);
    if (!id) return Promise.reject(Object.assign(new Error('风物点位 ID 无效'), { code: 'INVALID_ID' }));
    if (nextWished) {
      const body = targetMonth ? { targetMonth: Number(targetMonth) } : {};
      return requireHttp()
        .request({ path: `/scenery/spots/${id}/wish`, method: 'POST', data: body, authRequired: true })
        .then((res) => normalizeWishResult(res, getApiBaseUrl()));
    }
    return requireHttp()
      .request({ path: `/scenery/spots/${id}/wish`, method: 'DELETE', authRequired: true })
      .then((res) => normalizeWishResult(res, getApiBaseUrl()));
  }

  function uploadPostcardImage(filePath) {
    const client = requireHttp();
    if (typeof client.uploadImage !== 'function') {
      return Promise.reject(Object.assign(new Error('图片上传服务未就绪'), { code: 'NOT_CONFIGURED' }));
    }
    return client.uploadImage(filePath, 'file', 'POSTCARD');
  }

  function savePostcard(draft = {}) {
    const spotId = parseId(draft.spotId);
    const imageUrl = cleanText(draft.imageUrl);
    const blessingText = cleanText(draft.blessingText);
    if (!spotId) return Promise.reject(Object.assign(new Error('请先选择一个深大风物点位'), { code: 40001 }));
    if (!imageUrl) return Promise.reject(Object.assign(new Error('请先合成并上传明信片图片'), { code: 40001 }));
    if (blessingText.length > 120) {
      return Promise.reject(Object.assign(new Error('明信片寄语不能超过 120 字'), { code: 40001 }));
    }
    const visibilityRaw = cleanText(draft.visibility || 'PUBLIC').toUpperCase();
    const visibility = visibilityRaw === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    const payload = {
      spotId,
      imageUrl,
      blessingText,
      templateCode: cleanText(draft.templateCode) || 'VERTICAL_STAMP_34',
      visibility
    };
    return requireHttp()
      .request({ path: '/scenery/postcards', method: 'POST', data: payload, authRequired: true })
      .then((res) => ({
        postcard: normalizePostcard(res && (res.postcard || res), getApiBaseUrl()),
        newlyUnlockedStamp: (res && (res.newlyUnlockedStamp || res.newly_unlocked_stamp)) || null
      }));
  }

  function listMyPostcards(query = {}) {
    return requireHttp()
      .request({
        path: '/scenery/postcards/mine',
        method: 'GET',
        data: { page: query.page || 1, size: query.size || 20 },
        authRequired: true
      })
      .then((res) => {
        const list = Array.isArray(res)
          ? res
          : (res && Array.isArray(res.items) ? res.items : (res && Array.isArray(res.list) ? res.list : []));
        const items = list.map((item) => normalizePostcard(item, getApiBaseUrl())).filter(Boolean);
        return {
          total: toNonNegativeInt(res && res.total) || items.length,
          items
        };
      });
  }

  function listConversationsForShare() {
    return requireHttp()
      .request({ path: '/chats/conversations', method: 'GET', data: { page: 1, pageSize: 30 }, authRequired: true })
      .then((res) => {
        const list = Array.isArray(res)
          ? res
          : (res && Array.isArray(res.items) ? res.items : (res && Array.isArray(res.list) ? res.list : []));
        return list.filter(item => item && !item.readOnly).map((item) => {
          const id = parseId(item && (item.id ?? item.conversationId));
          if (!id) return null;
          const title = require('../utils/recipient-label')(item);
          return {
            id,
            title,
            type: cleanText(item.type || 'DIRECT').toUpperCase()
          };
        }).filter(Boolean);
      });
  }

  function sendPostcardToConversation(conversationId, postcardMeta) {
    const cid = parseId(conversationId);
    if (!cid) return Promise.reject(Object.assign(new Error('请选择有效的聊天会话'), { code: 'INVALID_ID' }));
    const content = buildPostcardChatPayload(postcardMeta);
    return requireHttp().request({
      path: `/chats/conversations/${cid}/messages`,
      method: 'POST',
      data: { messageType: 'POSTCARD', content },
      authRequired: true
    });
  }

  function recommendSeasonSpots({ campus = 'YUEHAI', month = new Date().getMonth() + 1, question = '' } = {}) {
    return requireHttp()
      .request({
        path: '/agent/scenery/season-recommend',
        method: 'POST',
        data: {
          campus: cleanText(campus).toUpperCase() === 'LIHU' ? 'LIHU' : 'YUEHAI',
          month: Number(month) || (new Date().getMonth() + 1),
          question: cleanText(question) || '这个月深大哪里最出片？'
        },
        authRequired: true,
        timeout: 30000
      })
      .then((res) => normalizeSeasonRecommend(res, getApiBaseUrl()));
  }

  function generateBlessingSuggestions({ spotId, draftText = '' } = {}) {
    const id = parseId(spotId);
    if (!id) return Promise.reject(Object.assign(new Error('风物点位 ID 无效'), { code: 'INVALID_ID' }));
    return requireHttp()
      .request({
        path: '/agent/scenery/blessing',
        method: 'POST',
        data: { spotId: id, draftText: cleanText(draftText) },
        authRequired: true,
        timeout: 30000
      })
      .then((res) => normalizeBlessingResult(res));
  }

  return {
    bind,
    getApiBaseUrl,
    getMapUrl,
    listSpots,
    getSpotDetail,
    getSpotFeed,
    toggleWish,
    uploadPostcardImage,
    savePostcard,
    listMyPostcards,
    listConversationsForShare,
    sendPostcardToConversation,
    recommendSeasonSpots,
    generateBlessingSuggestions
  };
}

const defaultScenery = createSceneryService();

module.exports = Object.assign(
  {
    CAMPUSES,
    CATEGORIES,
    CAMPUS_LABELS,
    CATEGORY_LABELS,
    MAP_RELATIVE_PATHS,
    createSceneryService,
    resolveAssetUrl,
    parseBloomMonths,
    formatBloomText,
    normalizeSpot,
    layoutMapPins,
    normalizeSpotList,
    normalizeFeedItem,
    normalizeSpotFeed,
    normalizePostcard,
    normalizeWishResult,
    normalizeBlessingResult,
    normalizeSeasonRecommend,
    buildPostcardChatPayload
  },
  defaultScenery
);
