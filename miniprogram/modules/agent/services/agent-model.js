// 「拾光助手」Agent 前端纯函数数据模型（零 wx 依赖，可直接在 Node 单元测试）。
// 严守“只生成草稿/建议，用户显式确认后再调用业务接口或回填表单”的交互边界。

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}

function parseId(value) {
  const text = cleanText(value);
  return /^[1-9]\d*$/.test(text) ? text : '';
}

function normalizeRecommendedTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const name = cleanText(item);
      if (name && !seen.has(name)) {
        seen.add(name);
        list.push({ id: '', name });
      }
    } else if (item && typeof item === 'object') {
      const id = parseId(item.id ?? item.tagId ?? item.value);
      const name = cleanText(item.name ?? item.label);
      const key = id || name;
      if (key && !seen.has(key)) {
        seen.add(key);
        list.push({ id, name: name || `#${id}` });
      }
    }
  }
  return list;
}

function normalizePolishResult(raw, originalDraft = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const polishedTitle = cleanText(src.polishedTitle ?? src.polished_title ?? src.title)
    || cleanText(originalDraft.title);
  const polishedContent = cleanText(src.polishedContent ?? src.polished_content ?? src.content)
    || cleanText(originalDraft.content);
  const recommendedTags = normalizeRecommendedTags(
    src.recommendedTags ?? src.recommended_tags ?? src.tags ?? []
  );
  const recommendedMood = cleanText(src.recommendedMood ?? src.recommended_mood ?? src.mood);

  const rawCircle = src.recommendedCircle ?? src.recommended_circle ?? src.circle;
  let recommendedCircle = null;
  if (typeof rawCircle === 'string' && cleanText(rawCircle)) {
    recommendedCircle = { id: '', name: cleanText(rawCircle) };
  } else if (rawCircle && typeof rawCircle === 'object') {
    const cName = cleanText(rawCircle.name ?? rawCircle.title);
    const cId = parseId(rawCircle.id ?? rawCircle.circleId);
    if (cName || cId) {
      recommendedCircle = { id: cId, name: cName || `圈子 #${cId}` };
    }
  }

  const rawModeration = src.moderationHint ?? src.moderation_hint ?? src.moderationWarning ?? src.riskWarning;
  const moderationHint = Array.isArray(rawModeration)
    ? rawModeration.map(cleanText).filter(Boolean).join('；')
    : cleanText(rawModeration);

  const fallbackMode = Boolean(src.fallbackMode ?? src.fallback_mode ?? src.localFallback);

  return {
    polishedTitle,
    polishedContent,
    recommendedTags,
    recommendedMood,
    recommendedCircle,
    moderationHint,
    summary: cleanText(src.summary ?? src.explanation),
    fallbackMode
  };
}

function normalizeRetrievedPost(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = parseId(raw.id ?? raw.postId ?? raw.post_id);
  if (!id) return null;
  const content = cleanText(raw.content ?? raw.excerpt ?? raw.summary);
  return {
    id,
    title: cleanText(raw.title) || '未命名印记',
    excerpt: content.length > 72 ? `${content.slice(0, 72)}…` : content,
    mood: cleanText(raw.mood),
    campusLocation: cleanText(raw.campusLocation ?? raw.campus_location),
    displayDate: cleanText(raw.eventDate ?? raw.event_date ?? raw.createdAt ?? raw.created_at)
  };
}

function normalizeSimilarUser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const userId = parseId(raw.userId ?? raw.user_id ?? raw.id);
  if (!userId) return null;
  const nickname = cleanText(raw.nickname ?? raw.username) || `同学 #${userId}`;
  const rawPct = raw.similarityPercent ?? raw.similarity_percent;
  const similarityPercent = rawPct !== undefined
    ? Math.max(0, Math.min(100, Math.round(Number(rawPct) || 0)))
    : (raw.similarityScore !== undefined ? Math.max(0, Math.min(100, Math.round(Number(raw.similarityScore) * 100))) : 0);

  const commonPoints = Array.isArray(raw.commonPoints ?? raw.common_points ?? raw.commonTags)
    ? (raw.commonPoints ?? raw.common_points ?? raw.commonTags).map(cleanText).filter(Boolean)
    : [];

  return {
    userId,
    nickname,
    initial: nickname.slice(0, 1),
    similarityPercent,
    commonPoints,
    reason: cleanText(raw.reason ?? raw.summary ?? commonPoints.join(' · ')),
    followed: Boolean(raw.followed ?? raw.isFollowing),
    followingBusy: false
  };
}

function normalizeStoryDraft(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = cleanText(raw.title);
  const rawIds = Array.isArray(raw.postIds ?? raw.post_ids) ? (raw.postIds ?? raw.post_ids) : [];
  const rawPosts = Array.isArray(raw.posts) ? raw.posts : [];

  const postIds = [];
  const postTitles = [];
  const seen = new Set();

  for (const p of rawPosts) {
    const pid = parseId(p && (p.id ?? p.postId));
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      postIds.push(pid);
      postTitles.push(cleanText(p.title) || `印记 #${pid}`);
    }
  }
  for (const rawId of rawIds) {
    const pid = parseId(rawId);
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      postIds.push(pid);
    }
  }

  if (!title && !postIds.length) return null;
  const visibilityRaw = cleanText(raw.visibility).toUpperCase();
  const visibility = (visibilityRaw === 'PUBLIC' || visibilityRaw === 'CONNECTIONS' || visibilityRaw === 'PRIVATE')
    ? visibilityRaw
    : 'PRIVATE';

  return {
    title: title || '拾光助手整理的故事集',
    description: cleanText(raw.description),
    visibility,
    postIds,
    postTitles,
    status: 'draft', // draft | saving | saved
    savedStoryId: ''
  };
}

function normalizeChatResponse(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const reply = cleanText(src.reply ?? src.answer ?? src.message) || '已为你整理好相关校园记忆。';
  const intent = cleanText(src.intent || 'GENERAL').toUpperCase();
  const fallbackMode = Boolean(src.fallbackMode ?? src.fallback_mode ?? src.localFallback);

  const rawPosts = Array.isArray(src.posts)
    ? src.posts
    : (Array.isArray(src.retrievedPosts) ? src.retrievedPosts : []);
  const posts = rawPosts.map(normalizeRetrievedPost).filter(Boolean);

  const rawUsers = Array.isArray(src.similarUsers)
    ? src.similarUsers
    : (Array.isArray(src.similar_users) ? src.similar_users : []);
  const similarUsers = rawUsers.map(normalizeSimilarUser).filter(Boolean);

  const storyDraft = normalizeStoryDraft(src.storyDraft ?? src.story_draft ?? null);

  return {
    reply,
    intent,
    fallbackMode,
    posts,
    similarUsers,
    storyDraft
  };
}

function matchTagIds(recommendedTags = [], availableTags = [], maxTags = 5) {
  const matched = [];
  const seen = new Set();
  for (const rec of recommendedTags) {
    if (matched.length >= maxTags) break;
    const recId = parseId(rec && rec.id);
    const recName = cleanText(rec && rec.name).toLowerCase();
    let targetValue = '';

    if (recId && availableTags.some((opt) => String(opt.value) === recId)) {
      targetValue = recId;
    } else if (recName) {
      const found = availableTags.find((opt) => cleanText(opt.label).toLowerCase() === recName);
      if (found) targetValue = String(found.value);
    }

    if (targetValue && !seen.has(targetValue)) {
      seen.add(targetValue);
      matched.push(targetValue);
    }
  }
  return matched;
}

module.exports = {
  cleanText,
  parseId,
  normalizePolishResult,
  normalizeChatResponse,
  normalizeStoryDraft,
  matchTagIds
};
