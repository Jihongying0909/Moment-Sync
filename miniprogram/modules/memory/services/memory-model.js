// 个人记忆馆纯函数数据模型（零 wx 依赖，可直接在 Node 单元测试）。
// 覆盖四维时光轴、收藏与回响、故事集与好友共建、时光胶囊锁定期守卫、年度拾光报告。

const VISIBILITY_LABELS = Object.freeze({
  PUBLIC: '公开可见',
  CONNECTIONS: '好友与关注可见',
  PRIVATE: '仅自己可见'
});

const REACTION_LABELS = Object.freeze({
  RESONATE: '同频共鸣',
  WARM: '暖心',
  FUNNY: '好笑',
  CHEER: '加油',
  FAVORITE: '收藏'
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

function normalizeVisibility(raw) {
  const upper = cleanText(raw).toUpperCase();
  if (upper === 'PUBLIC' || upper === 'CONNECTIONS' || upper === 'PRIVATE') {
    return upper;
  }
  return 'PUBLIC';
}

function parseDateMs(raw) {
  if (raw === null || raw === undefined || raw === '') return NaN;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  const str = cleanText(raw);
  if (!str) return NaN;
  if (/^\d{10,13}$/.test(str)) {
    const num = Number(str);
    return str.length === 10 ? num * 1000 : num;
  }
  // 兼容后端返回 "YYYY-MM-DD HH:mm:ss" 及 ISO 格式，规避 iOS Date 解析 "-" 的兼容性差异
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  if (Number.isFinite(parsed)) return parsed;
  const slashFallback = Date.parse(str.replace(/-/g, '/'));
  return Number.isFinite(slashFallback) ? slashFallback : NaN;
}

function extractDateParts(raw) {
  const text = cleanText(raw);
  const match = text.match(/(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/);
  if (match) {
    return {
      year: match[1],
      month: match[2].padStart(2, '0'),
      day: (match[3] || '01').padStart(2, '0'),
      ym: `${match[1]}-${match[2].padStart(2, '0')}`,
      ymd: `${match[1]}-${match[2].padStart(2, '0')}-${(match[3] || '01').padStart(2, '0')}`
    };
  }
  return { year: '', month: '', day: '', ym: '未标注日期', ymd: text };
}

function extractFirstImageUrl(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const direct = cleanText(raw.coverUrl ?? raw.cover_url ?? raw.imageUrl ?? raw.image_url);
  if (direct) return direct;
  const media = Array.isArray(raw.mediaList)
    ? raw.mediaList
    : (Array.isArray(raw.postMedia) ? raw.postMedia : (Array.isArray(raw.media) ? raw.media : []));
  if (!media.length) return '';
  const sorted = media.slice().sort((a, b) => Number(a.sortOrder ?? a.sort_order ?? 0) - Number(b.sortOrder ?? b.sort_order ?? 0));
  const img = sorted.find((m) => String(m.type ?? m.mediaType ?? m.media_type ?? 'IMAGE').toUpperCase() !== 'VIDEO');
  return cleanText(img && (img.mediaUrl ?? img.media_url ?? img.coverUrl ?? img.url));
}

function normalizeTagList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const result = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const name = cleanText(item);
      if (name && !seen.has(name)) {
        seen.add(name);
        result.push({ id: '', name });
      }
    } else if (item && typeof item === 'object') {
      const id = parseId(item.id ?? item.tagId);
      const name = cleanText(item.name ?? item.label);
      const key = id || name;
      if (key && !seen.has(key)) {
        seen.add(key);
        result.push({ id, name: name || `#${id}` });
      }
    }
  }
  return result;
}

function normalizePostPreview(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.postId ?? raw.post_id);
  const title = cleanText(raw.title) || '未命名印记';
  const content = cleanText(raw.content ?? raw.excerpt ?? raw.summary);
  const excerpt = content.length > 90 ? `${content.slice(0, 90)}…` : content;
  const eventDate = cleanText(raw.eventDate ?? raw.event_date);
  const createdAt = cleanText(raw.createdAt ?? raw.created_at);
  const displayDate = eventDate || createdAt;
  const dateParts = extractDateParts(displayDate);
  const reactionType = cleanText(raw.reactionType ?? raw.reaction_type).toUpperCase();
  const authorObj = raw.author && typeof raw.author === 'object' ? raw.author : null;

  return {
    id,
    title,
    content,
    excerpt,
    scenerySpotId: parseId(raw.scenerySpotId ?? raw.scenery_spot_id),
    imageUrl: extractFirstImageUrl(raw),
    mood: cleanText(raw.mood),
    campusLocation: cleanText(raw.campusLocation ?? raw.campus_location),
    eventDate,
    createdAt,
    displayDate: dateParts.ymd || displayDate,
    year: dateParts.year,
    month: dateParts.month,
    ym: dateParts.ym,
    tags: normalizeTagList(raw.tags),
    visibility: normalizeVisibility(raw.visibility),
    visibilityLabel: VISIBILITY_LABELS[normalizeVisibility(raw.visibility)],
    ratingAvg: Number(raw.ratingAvg ?? raw.rating_avg ?? 0) || 0,
    reactionType,
    reactionLabel: REACTION_LABELS[reactionType] || '',
    sortOrder: toNonNegativeInt(raw.sortOrder ?? raw.sort_order),
    authorNickname: cleanText((authorObj && authorObj.nickname) || raw.authorNickname || raw.author_nickname)
  };
}

function groupPostsByYearMonth(posts) {
  const map = new Map();
  for (const post of posts) {
    const key = post.ym || '未标注日期';
    if (!map.has(key)) {
      map.set(key, {
        key,
        year: post.year,
        month: post.month,
        label: post.year && post.month ? `${post.year} 年 ${Number(post.month)} 月` : key,
        items: []
      });
    }
    map.get(key).items.push(post);
  }
  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
}

function normalizeMoodStats(rawStats, fallbackPosts = []) {
  const rows = [];
  if (Array.isArray(rawStats) && rawStats.length) {
    for (const item of rawStats) {
      if (!item || typeof item !== 'object') continue;
      const mood = cleanText(item.mood ?? item.name ?? item.label);
      const count = toNonNegativeInt(item.count ?? item.value ?? item.total);
      if (mood && count > 0) rows.push({ mood, count });
    }
  } else if (rawStats && typeof rawStats === 'object' && !Array.isArray(rawStats)) {
    for (const [mood, count] of Object.entries(rawStats)) {
      const cleanMood = cleanText(mood);
      const num = toNonNegativeInt(count);
      if (cleanMood && num > 0) rows.push({ mood: cleanMood, count: num });
    }
  } else if (fallbackPosts.length) {
    const counter = new Map();
    for (const post of fallbackPosts) {
      if (!post.mood) continue;
      counter.set(post.mood, (counter.get(post.mood) || 0) + 1);
    }
    for (const [mood, count] of counter.entries()) {
      rows.push({ mood, count });
    }
  }

  rows.sort((a, b) => b.count - a.count);
  const total = rows.reduce((sum, item) => sum + item.count, 0) || 1;
  return rows.map((item) => ({
    mood: item.mood,
    count: item.count,
    percent: Math.max(6, Math.round((item.count / total) * 100))
  }));
}

function normalizeFootprints(rawFootprints, fallbackPosts = []) {
  const rows = [];
  if (Array.isArray(rawFootprints) && rawFootprints.length) {
    for (const item of rawFootprints) {
      if (!item || typeof item !== 'object') continue;
      const location = cleanText(item.campusLocation ?? item.campus_location ?? item.location ?? item.name);
      if (!location) continue;
      rows.push({
        location,
        count: toNonNegativeInt(item.count ?? item.postCount ?? item.total ?? 1),
        latestDate: cleanText(item.latestDate ?? item.latest_date ?? item.lastVisitAt),
        latestTitle: cleanText(item.latestTitle ?? item.latest_title),
        coverUrl: cleanText(item.coverUrl ?? item.cover_url ?? item.imageUrl)
      });
    }
  } else if (fallbackPosts.length) {
    const byLoc = new Map();
    for (const post of fallbackPosts) {
      if (!post.campusLocation) continue;
      if (!byLoc.has(post.campusLocation)) {
        byLoc.set(post.campusLocation, {
          location: post.campusLocation,
          count: 0,
          latestDate: post.displayDate,
          latestTitle: post.title,
          coverUrl: post.imageUrl
        });
      }
      const entry = byLoc.get(post.campusLocation);
      entry.count += 1;
      if (!entry.coverUrl && post.imageUrl) entry.coverUrl = post.imageUrl;
    }
    for (const entry of byLoc.values()) rows.push(entry);
  }
  return rows.sort((a, b) => b.count - a.count);
}

function normalizeTimeline(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let flatPosts = [];
  let groups = [];

  if (Array.isArray(src.groups) && src.groups.length) {
    groups = src.groups.map((g) => {
      const items = (Array.isArray(g.items) ? g.items : (Array.isArray(g.posts) ? g.posts : []))
        .map(normalizePostPreview)
        .filter(Boolean);
      flatPosts = flatPosts.concat(items);
      return {
        key: cleanText(g.key || g.month || g.label) || '未标注日期',
        year: cleanText(g.year),
        month: cleanText(g.month),
        label: cleanText(g.label || g.month || g.key) || '未标注日期',
        items
      };
    });
  } else {
    const rawItems = Array.isArray(src)
      ? src
      : (Array.isArray(src.items) ? src.items : (Array.isArray(src.posts) ? src.posts : (Array.isArray(src.timeline) ? src.timeline : [])));
    flatPosts = rawItems.map(normalizePostPreview).filter(Boolean);
    groups = groupPostsByYearMonth(flatPosts);
  }

  const rawOnThisDay = Array.isArray(src.onThisDay)
    ? src.onThisDay
    : (Array.isArray(src.on_this_day) ? src.on_this_day : []);
  const onThisDay = rawOnThisDay.map(normalizePostPreview).filter(Boolean);

  const moodStats = normalizeMoodStats(src.moodStats ?? src.mood_stats ?? src.moodDistribution, flatPosts);
  const footprints = normalizeFootprints(src.footprints ?? src.campusFootprints ?? src.campus_footprints ?? src.locations, flatPosts);

  const rawTagStats = Array.isArray(src.tagStats) ? src.tagStats : (Array.isArray(src.tag_stats) ? src.tag_stats : []);
  const tagStats = rawTagStats.map((t) => ({
    id: parseId(t.id ?? t.tagId),
    name: cleanText(t.name ?? t.tagName),
    count: toNonNegativeInt(t.count ?? t.total)
  })).filter((t) => t.name);

  const yearSet = new Set();
  if (Array.isArray(src.availableYears)) {
    src.availableYears.forEach((y) => { if (cleanText(y)) yearSet.add(cleanText(y)); });
  }
  flatPosts.forEach((p) => { if (p.year) yearSet.add(p.year); });
  const availableYears = Array.from(yearSet).sort((a, b) => b.localeCompare(a));

  return {
    totalCount: toNonNegativeInt(src.total ?? src.totalCount) || flatPosts.length,
    groups,
    ...(src.notebook?{notebook:src.notebook}:{}),
    onThisDay,
    moodStats,
    footprints,
    tagStats,
    availableYears
  };
}

function normalizeFavorites(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(raw)
    ? raw
    : (Array.isArray(src.items) ? src.items : (Array.isArray(src.list) ? src.list : []));
  const items = list.map((entry) => {
    if (entry && entry.post && typeof entry.post === 'object') {
      const preview = normalizePostPreview(entry.post);
      if (!preview) return null;
      const rType = cleanText(entry.reactionType ?? entry.reaction_type ?? preview.reactionType).toUpperCase();
      preview.reactionType = rType;
      preview.reactionLabel = REACTION_LABELS[rType] || preview.reactionLabel || '回响';
      return preview;
    }
    return normalizePostPreview(entry);
  }).filter(Boolean);

  return {
    total: toNonNegativeInt(src.total) || items.length,
    items
  };
}

function formatCountdown(unlockAt, nowMs = Date.now()) {
  const targetMs = parseDateMs(unlockAt);
  if (!Number.isFinite(targetMs)) {
    return {
      locked: false,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      label: '开启时间待定'
    };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {
      locked: false,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      label: '已开启'
    };
  }
  const totalMinutes = Math.ceil(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  let label = '即将开启';
  if (days > 0) {
    label = `还剩 ${days} 天 ${hours} 小时开启`;
  } else if (hours > 0) {
    label = `还剩 ${hours} 小时 ${minutes} 分钟开启`;
  } else if (minutes > 0) {
    label = `还剩 ${minutes} 分钟开启`;
  }

  return {
    locked: true,
    remainingMs: diff,
    days,
    hours,
    minutes,
    label
  };
}

// 严格遵守胶囊锁定期守卫：未到 unlockAt 或后端标记 locked 时，前端强制清空正文与媒体字段，绝不渲染。
function normalizeCapsule(raw, nowMs = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.postId ?? raw.post_id);
  const unlockAt = cleanText(raw.capsuleUnlockAt ?? raw.capsule_unlock_at ?? raw.unlockAt ?? raw.unlock_at);
  const countdown = formatCountdown(unlockAt, nowMs);
  const backendLocked = raw.locked === true || raw.isLocked === true || raw.isUnlocked === false || raw.unlocked === false;
  const locked = backendLocked || countdown.locked;

  const base = {
    id,
    title: cleanText(raw.title) || '未命名时光胶囊',
    unlockAt,
    createdAt: cleanText(raw.createdAt ?? raw.created_at),
    locked,
    countdownLabel: locked ? (cleanText(raw.countdownText) || countdown.label) : '已开启',
    remainingDays: locked ? countdown.days : 0,
    visibility: normalizeVisibility(raw.visibility),
    visibilityLabel: VISIBILITY_LABELS[normalizeVisibility(raw.visibility)]
  };

  if (locked) {
    return Object.assign(base, {
      content: '',
      excerpt: '',
      imageUrl: '',
      mood: '',
      campusLocation: ''
    });
  }

  const content = cleanText(raw.content ?? raw.excerpt);
  return Object.assign(base, {
    content,
    excerpt: content.length > 90 ? `${content.slice(0, 90)}…` : content,
    imageUrl: extractFirstImageUrl(raw),
    mood: cleanText(raw.mood),
    campusLocation: cleanText(raw.campusLocation ?? raw.campus_location)
  });
}

function normalizeCapsulesList(raw, nowMs = Date.now()) {
  const list = Array.isArray(raw)
    ? raw
    : (raw && Array.isArray(raw.items) ? raw.items : (raw && Array.isArray(raw.list) ? raw.list : []));
  const capsules = list.map((item) => normalizeCapsule(item, nowMs)).filter(Boolean);
  const lockedList = capsules.filter((c) => c.locked);
  const unlockedList = capsules.filter((c) => !c.locked);
  return {
    all: capsules,
    lockedList,
    unlockedList,
    lockedCount: lockedList.length,
    unlockedCount: unlockedList.length
  };
}

function normalizeCollaborator(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const userId = parseId(raw.userId ?? raw.user_id ?? raw.id);
  if (!userId) return null;
  const nickname = cleanText(raw.nickname ?? raw.username) || `同学 #${userId}`;
  return {
    userId,
    nickname,
    avatarUrl: cleanText(raw.avatarUrl ?? raw.avatar_url),
    role: cleanText(raw.role || 'EDITOR').toUpperCase(),
    initial: nickname.slice(0, 1)
  };
}

function normalizeStory(raw, currentUserId = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.storyId ?? raw.story_id);
  const ownerObj = raw.owner && typeof raw.owner === 'object' ? raw.owner : null;
  const ownerId = parseId(raw.ownerId ?? raw.owner_id ?? (ownerObj && ownerObj.id));
  const visibility = normalizeVisibility(raw.visibility);
  const collaborators = (Array.isArray(raw.collaborators) ? raw.collaborators : [])
    .map(normalizeCollaborator)
    .filter(Boolean);
  const rawPosts = Array.isArray(raw.posts)
    ? raw.posts
    : (Array.isArray(raw.items) ? raw.items : []);
  const posts = rawPosts.map(normalizePostPreview).filter(Boolean)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const meId = parseId(currentUserId);
  const isOwner = Boolean(meId && ownerId && meId === ownerId) || raw.isOwner === true;
  const isCollaborator = Boolean(meId && collaborators.some((c) => c.userId === meId));

  return {
    id,
    ownerId,
    ownerNickname: cleanText((ownerObj && ownerObj.nickname) || raw.ownerNickname || raw.owner_nickname),
    title: cleanText(raw.title) || '未命名故事集',
    description: cleanText(raw.description),
    coverUrl: cleanText(raw.coverUrl ?? raw.cover_url) || (posts[0] && posts[0].imageUrl) || '',
    visibility,
    visibilityLabel: VISIBILITY_LABELS[visibility],
    postCount: toNonNegativeInt(raw.postCount ?? raw.post_count) || posts.length,
    collaboratorCount: toNonNegativeInt(raw.collaboratorCount ?? raw.collaborator_count) || collaborators.length,
    collaborators,
    posts,
    isOwner,
    canEdit: raw.canEdit === undefined ? isOwner : raw.canEdit === true,
    canEditPosts: raw.canEditPosts === undefined ? (isOwner || isCollaborator) : raw.canEditPosts === true,
    createdAt: cleanText(raw.createdAt ?? raw.created_at),
    updatedAt: cleanText(raw.updatedAt ?? raw.updated_at)
  };
}

function validateStoryDraft(draft = {}) {
  const title = cleanText(draft.title);
  if (!title || title.length > 100) {
    const error = new Error('故事集标题需为 1 到 100 字');
    error.code = 40001;
    throw error;
  }
  const description = cleanText(draft.description);
  if (description.length > 500) {
    const error = new Error('故事集简介不能超过 500 字');
    error.code = 40001;
    throw error;
  }
  const visibility = normalizeVisibility(draft.visibility);
  const coverUrl = cleanText(draft.coverUrl);

  const postIds = [];
  const seenPosts = new Set();
  for (const rawId of (Array.isArray(draft.postIds) ? draft.postIds : [])) {
    const valid = parseId(rawId);
    if (valid && !seenPosts.has(valid)) {
      seenPosts.add(valid);
      postIds.push(valid);
    }
  }

  const collaboratorIds = [];
  const seenCols = new Set();
  for (const rawId of (Array.isArray(draft.collaboratorIds) ? draft.collaboratorIds : [])) {
    const valid = parseId(rawId);
    if (valid && !seenCols.has(valid)) {
      seenCols.add(valid);
      collaboratorIds.push(valid);
    }
  }

  const payload = {
    title,
    description,
    visibility
  };
  if (coverUrl) payload.coverUrl = coverUrl;
  if (postIds.length) payload.postIds = postIds;
  if (collaboratorIds.length) payload.collaboratorIds = collaboratorIds;
  return payload;
}

function normalizeAnnualReport(raw, fallbackYear = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const year = cleanText(src.year || fallbackYear) || String(new Date().getFullYear());
  const postCount = toNonNegativeInt(src.postCount ?? src.post_count ?? src.totalPosts);
  const imageCount = toNonNegativeInt(src.imageCount ?? src.image_count ?? src.totalImages);
  const videoCount = toNonNegativeInt(src.videoCount ?? src.video_count ?? src.totalVideos);
  const activeDays = toNonNegativeInt(src.activeDays ?? src.active_days);
  const mostActiveMonth = cleanText(src.mostActiveMonth ?? src.most_active_month ?? src.peakMonth) || '待解锁';

  const topTags = (Array.isArray(src.topTags) ? src.topTags : (Array.isArray(src.top_tags) ? src.top_tags : []))
    .map((item) => {
      if (typeof item === 'string') return { name: cleanText(item), count: 0 };
      return {
        id: parseId(item && (item.id ?? item.tagId)),
        name: cleanText(item && (item.name ?? item.tagName ?? item.label)),
        count: toNonNegativeInt(item && (item.count ?? item.total))
      };
    })
    .filter((t) => t.name);

  const topLocations = (Array.isArray(src.topLocations) ? src.topLocations : (Array.isArray(src.top_locations) ? src.top_locations : []))
    .map((item) => {
      if (typeof item === 'string') return { location: cleanText(item), count: 0 };
      return {
        location: cleanText(item && (item.location ?? item.campusLocation ?? item.name)),
        count: toNonNegativeInt(item && (item.count ?? item.total))
      };
    })
    .filter((l) => l.location);

  const moodDistribution = normalizeMoodStats(src.moodDistribution ?? src.mood_distribution ?? src.moodStats);

  const inter = src.interactionsReceived ?? src.interactions_received ?? src.interactions ?? {};
  const reactionCount = toNonNegativeInt(inter.reactions ?? inter.reactionCount ?? src.reactionCount);
  const commentCount = toNonNegativeInt(inter.comments ?? inter.commentCount ?? src.commentCount);
  const favoriteCount = toNonNegativeInt(inter.favorites ?? inter.favoriteCount ?? src.favoriteCount);
  const ratingCount = toNonNegativeInt(inter.ratings ?? inter.ratingCount ?? src.ratingCount);
  const interactionTotal = toNonNegativeInt(inter.total ?? src.totalInteractions)
    || (reactionCount + commentCount + favoriteCount + ratingCount);

  const rawHighlight = src.highlightPost ?? src.highlight_post ?? src.representativePost ?? null;
  const highlightPost = normalizePostPreview(rawHighlight);

  const rawBuddy = src.similarBuddy ?? src.similar_buddy ?? src.topBuddy ?? null;
  const similarBuddy = rawBuddy && typeof rawBuddy === 'object' ? {
    userId: parseId(rawBuddy.userId ?? rawBuddy.user_id ?? rawBuddy.id),
    nickname: cleanText(rawBuddy.nickname ?? rawBuddy.username) || '同频同学',
    avatarUrl: cleanText(rawBuddy.avatarUrl ?? rawBuddy.avatar_url),
    similarityPercent: toNonNegativeInt(
      rawBuddy.similarityPercent
      ?? rawBuddy.similarity_percent
      ?? (rawBuddy.similarityScore !== undefined ? Math.round(Number(rawBuddy.similarityScore) * 100) : 0)
    ),
    commonSummary: cleanText(rawBuddy.commonSummary ?? rawBuddy.common_summary ?? rawBuddy.reason)
  } : null;

  const isEmpty = postCount === 0 && imageCount === 0 && videoCount === 0 && !highlightPost;

  return {
    year,
    isEmpty,
    postCount,
    imageCount,
    videoCount,
    activeDays,
    mostActiveMonth,
    topTags,
    topLocations,
    moodDistribution,
    interactions: {
      reactions: reactionCount,
      comments: commentCount,
      favorites: favoriteCount,
      ratings: ratingCount,
      total: interactionTotal
    },
    highlightPost,
    similarBuddy
  };
}

module.exports = {
  VISIBILITY_LABELS,
  REACTION_LABELS,
  cleanText,
  parseId,
  normalizeVisibility,
  parseDateMs,
  formatCountdown,
  normalizePostPreview,
  normalizeTimeline,
  normalizeFavorites,
  normalizeCapsule,
  normalizeCapsulesList,
  normalizeCollaborator,
  normalizeStory,
  validateStoryDraft,
  normalizeAnnualReport
};
