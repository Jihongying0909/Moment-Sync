// 江可妮：第二周多媒体 / 五栏流 / 互动体系的纯函数模型层。
// 不依赖 wx，便于在 Node 中直接做逻辑自测；所有 BIGINT ID 一律按字符串处理。

var base = require('./post-model');

var LIMITS = {
  imageCount: 9,
  imageMb: 10,
  videoMb: 50,
  ratingMin: 1,
  ratingMax: 5,
  reportReason: 200
};

var VISIBILITIES = ['PUBLIC', 'CONNECTIONS', 'PRIVATE'];
var FEED_TABS = ['latest', 'following', 'similar', 'hot', 'circle'];
var REACTIONS = ['RESONATE', 'WARM', 'FUNNY', 'CHEER', 'FAVORITE'];
var MEDIA_TYPES = ['IMAGE', 'VIDEO'];

function failure(message, code) {
  return base.failure(message, code);
}

function text(value) {
  return base.text(value);
}

function firstValue() {
  for (var i = 0; i < arguments.length; i += 1) {
    var value = arguments[i];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return '';
}

function idString(value) {
  var raw = text(value);
  return /^[1-9]\d*$/.test(raw) ? raw : '';
}

function inList(value, list, fallback) {
  var normalized = text(value).toUpperCase();
  return list.indexOf(normalized) !== -1 ? normalized : fallback;
}

function feedTab(value) {
  var normalized = text(value).toLowerCase();
  return FEED_TABS.indexOf(normalized) !== -1 ? normalized : 'latest';
}

function visibility(value) {
  return inList(value, VISIBILITIES, 'PUBLIC');
}

function reactionType(value) {
  var normalized = text(value).toUpperCase();
  if (REACTIONS.indexOf(normalized) === -1) {
    throw failure('回响类型无效', 40001);
  }
  return normalized;
}

function mediaType(value) {
  var normalized = text(value).toUpperCase();
  return MEDIA_TYPES.indexOf(normalized) !== -1 ? normalized : 'IMAGE';
}

// 日期格式统一为 YYYY-MM-DD，避免把Date对象或本地化字符串传给后端。
function normalizeDate(value) {
  var raw = text(value);
  if (!raw) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw failure('日期格式应为 YYYY-MM-DD', 40001);
  }
  var parts = raw.split('-');
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var day = Number(parts[2]);
  var date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw failure('日期不存在，请重新选择', 40001);
  }
  return raw;
}

// 后端 Inputs.time 要求 yyyy-MM-dd HH:mm[:ss]；日期 picker 只返回 yyyy-MM-dd。
// 提交前补齐为当天 00:00:00，避免「时间格式无效」。已是完整时间的保持原样。
function fullUnlockTime(value) {
  var raw = text(value);
  if (!raw) return '';
  var normalized = raw.replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized + ' 00:00:00';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(normalized)) return normalized + ':00';
  return raw;
}

// 把时间戳格式化为本地 YYYY-MM-DD，用于「事件日期不能晚于今天」校验。
function localDateStamp(now) {
  var d = now instanceof Date ? now : new Date(typeof now === 'number' ? now : Date.now());
  var y = d.getFullYear();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 时光胶囊开启时间必须晚于当前时刻，未到期由后端严格锁内容。
function normalizeUnlockAt(value, now, existing) {
  var raw = text(value);
  if (!raw) return '';
  var timestamp = Date.parse(raw.replace(' ', 'T'));
  if (!isFinite(timestamp)) throw failure('开启时间格式无效', 40001);
  var current = now instanceof Date ? now.getTime() : (typeof now === 'number' ? now : Date.now());
  if (timestamp <= current && raw !== existing) throw failure('开启时间必须晚于现在', 40001);
  return raw;
}

function normalizeMedia(input) {
  var source = Array.isArray(input) ? input : [];
  var result = [];
  for (var i = 0; i < source.length; i += 1) {
    var item = source[i];
    var raw = typeof item === 'string' ? item : (item && typeof item === 'object'
      ? firstValue(item.url, item.mediaUrl, item.imageUrl, item.videoUrl, item.path)
      : '');
    var url = text(raw);
    if (!url) continue;
    result.push({
      type: mediaType(item && typeof item === 'object' ? firstValue(item.type, item.mediaType) : ''),
      url: url,
      sortOrder: result.length
    });
  }
  return result;
}

function normalizeMediaForPost(raw) {
  var source = raw || {};
  var media = firstValue(source.postMedia, source.medias, source.media, source.images);
  if (Array.isArray(media)) return normalizeMedia(media);
  // 兼容只有单张 imageUrl 的第一周详情响应。
  var single = text(firstValue(source.imageUrl, source.coverUrl, source.cover, source.mediaUrl));
  return single ? [{ type: 'IMAGE', url: single, sortOrder: 0 }] : [];
}

function validateDraft(draft) {
  var source = draft || {};
  // 复用第一周标题 / 正文 / 标签 / 心情 / 地点校验，保持提示文案一致。
  var validated = base.validateDraft(source);
  var media = normalizeMedia(firstValue(source.media, source.mediaList));
  var legacyImages = Array.isArray(source.imagePaths) ? source.imagePaths : [];
  for (var i = 0; i < legacyImages.length; i += 1) {
    var path = text(legacyImages[i]);
    if (path && !media.some(function (item) { return item.url === path; })) {
      media.push({ type: 'IMAGE', url: path, sortOrder: media.length });
    }
  }
  // 兼容第一周单图字段：没有数组媒体但有 imagePath 时补成一个图片项。
  if (!media.length && text(validated.imagePath)) {
    media.push({ type: 'IMAGE', url: validated.imagePath, sortOrder: 0 });
  }
  if (media.length > LIMITS.imageCount) {
    throw failure('最多选择 ' + LIMITS.imageCount + ' 张图片或视频', 40001);
  }
  var videos = media.filter(function (item) { return item.type === 'VIDEO'; });
  if (videos.length > 1) throw failure('每条印记最多上传 1 个视频', 40001);

  var eventDate = normalizeDate(firstValue(source.eventDate, source.event_date));
  // 事件发生日期不允许晚于今天（防草稿/脚本绕过 picker 的前端限制）。
  if (eventDate && eventDate > localDateStamp(source.now)) {
    throw failure('事件发生日期不能晚于今天', 40001);
  }
  var unlockAt = normalizeUnlockAt(firstValue(source.unlockAt, source.unlock_at), source.now, source.existingUnlockAt);
  // 普通印记的事件日期可留空（默认今天）；开启时光胶囊时，事件日期与开启日期均必填。
  if (unlockAt && !eventDate) throw failure('时光胶囊需要先选择事件日期', 40001);
  if (source.isCapsule && !unlockAt) throw failure('请选择时光胶囊开启日期', 40001);

  var circleId = idString(source.circleId);
  var requestedSpot = firstValue(source.scenerySpotId, source.spotId);
  var spotId = scenerySpotId(requestedSpot);
  // 第三周：空串表示不关联；非空但不是正整数 ID 时提前拦截，避免后端 400 后才报错。
  if (text(requestedSpot) && !spotId) throw failure('风物点位 ID 无效', 40001);
  return {
    title: validated.title,
    content: validated.content,
    tagIds: validated.tagIds,
    mood: validated.mood,
    campusLocation: validated.campusLocation,
    media: media,
    eventDate: eventDate,
    visibility: visibility(source.visibility),
    circleId: circleId,
    unlockAt: unlockAt,
    scenerySpotId: spotId
  };
}

// 兼容第一周后端：imageUrl 仍带第一张图；第二周后端优先读取 media 数组。
function toPayload(draft, uploadedUrls) {
  var urls = Array.isArray(uploadedUrls) ? uploadedUrls : (uploadedUrls ? [uploadedUrls] : []);
  var media = normalizeMedia(draft.media);
  var byPath = {};
  for (var i = 0; i < urls.length; i += 1) {
    var entry = urls[i];
    if (entry && typeof entry === 'object' && entry.path) {
      byPath[entry.path] = text(entry.url);
    } else if (typeof entry === 'string' && i < media.length) {
      byPath[media[i].url] = entry;
    }
  }
  media = media.map(function (item) {
    return { type: item.type, url: byPath[item.url] || item.url, sortOrder: item.sortOrder };
  });

  var payload = {
    title: draft.title,
    content: draft.content,
    tagIds: draft.tagIds || [],
    media: media,
    visibility: draft.visibility || 'PUBLIC'
  };
  var firstImage = '';
  for (var j = 0; j < media.length; j += 1) {
    if (media[j].type === 'IMAGE') { firstImage = media[j].url; break; }
  }
  if (firstImage) payload.imageUrl = firstImage;
  if (draft.mood) payload.mood = draft.mood;
  if (draft.campusLocation) payload.campusLocation = draft.campusLocation;
  if (draft.eventDate) payload.eventDate = draft.eventDate;
  if (draft.circleId) payload.circleId = draft.circleId;
  if (draft.unlockAt) payload.unlockAt = fullUnlockTime(draft.unlockAt);
  var spotId = scenerySpotId(firstValue(draft.scenerySpotId, draft.spotId));
  if (spotId) payload.scenerySpotId = spotId;
  return payload;
}

// 第三周：发帖关联风物点位后，详情/列表需要回链风物墙。ID 保持 BIGINT 字符串。
function scenerySpotId(value) {
  return idString(firstValue(value, (rawSpot(value) || {}).spotId));
}

function rawSpot(value) {
  return value && typeof value === 'object' ? value : null;
}

// 第三周：兼容手册 newlyUnlockedStamp 与分工文档 newlyUnlockedSpot 两种命名。
function normalizeUnlockedStamp(raw) {
  var source = rawSpot(raw);
  if (!source) return null;
  var spotId = idString(firstValue(source.spotId, source.spot_id, source.id));
  if (!spotId) return null;
  return {
    spotId: spotId,
    spotName: text(firstValue(source.spotName, source.spot_name, source.name)) || '深大风物',
    stampLabel: text(firstValue(source.stampLabel, source.stamp_label)) || '荔园',
    stampedAt: text(firstValue(source.stampedAt, source.stamped_at))
  };
}

function unlockedStampFromResult(result) {
  var source = rawSpot(result);
  if (!source) return null;
  return normalizeUnlockedStamp(firstValue(
    source.newlyUnlockedStamp,
    source.newly_unlocked_stamp,
    source.newlyUnlockedSpot,
    source.newly_unlocked_spot
  ));
}

function normalizePost(raw) {
  var post = base.normalizePost(raw) || {};
  if (!post.id) return null;
  var source = rawSpot(raw) || {};
  post.scenerySpotId = scenerySpotId(firstValue(source.scenerySpotId, source.scenery_spot_id, source.spotId));
  post.scenerySpotName = text(firstValue(source.scenerySpotName, source.scenery_spot_name));
  post.media = normalizeMediaForPost(raw);
  post.imageUrls = post.media.filter(function (item) { return item.type === 'IMAGE'; })
    .map(function (item) { return item.url; });
  post.videoUrl = (post.media.filter(function (item) { return item.type === 'VIDEO'; })[0] || {}).url || '';
  post.visibility = visibility(raw.visibility);
  post.eventDate = normalizeDate(firstValue(raw.eventDate, raw.event_date));
  post.circleId = idString(firstValue(raw.circleId, raw.circle_id));
  post.unlockAt = text(firstValue(raw.unlockAt, raw.unlock_at));
  var rating = Number(firstValue(raw.ratingAvg, raw.rating_avg));
  post.ratingAvg = isFinite(rating) && rating > 0 ? Math.round(rating * 10) / 10 : 0;
  var ratingCount = Number(firstValue(raw.ratingCount, raw.rating_count));
  post.ratingCount = isFinite(ratingCount) && ratingCount > 0 ? Math.floor(ratingCount) : 0;
  var resonanceCount = Number(firstValue(raw.resonanceCount, raw.resonance_count));
  post.resonanceCount = isFinite(resonanceCount) && resonanceCount > 0 ? Math.floor(resonanceCount) : 0;
  post.myRating = Number(firstValue(raw.myRating, raw.my_rating)) || 0;
  post.reactions = Array.isArray(raw.reactions) ? raw.reactions.map(text).filter(Boolean) : [];
  return post;
}

function normalizeResonances(raw) {
  var source = raw && Array.isArray(raw.items) ? raw.items : (Array.isArray(raw) ? raw : []);
  var result = [];
  for (var i = 0; i < source.length; i += 1) {
    var item = source[i];
    if (!item || typeof item !== 'object') continue;
    var title = text(firstValue(item.title, item.summary, item.label));
    if (!title) continue;
    var count = Number(firstValue(item.count, item.memberCount, item.postCount));
    var kind = text(firstValue(item.kind, item.type)) || 'LOCATION';
    var label = text(firstValue(item.label, item.name)) || title;
    var eventDay = normalizeDate(firstValue(item.eventDay, item.event_date, item.date));
    result.push({
      id: idString(item.id) || [kind, eventDay, label].join('|'),
      title: title,
      count: isFinite(count) && count > 0 ? Math.floor(count) : 0,
      kind: kind,
      label: label,
      eventDay: eventDay,
      postIds: Array.isArray(item.postIds) ? item.postIds.map(idString).filter(Boolean) : []
    });
  }
  return result;
}

function buildFeedQuery(tab, page, pageSize) {
  var query = base.buildPageQuery(page, pageSize);
  query.tab = feedTab(tab);
  return query;
}

// 高级检索：仅透传用户实际填写的条件，避免空字段污染后端查询。
function buildSearchQuery(filters, page, pageSize) {
  var source = filters || {};
  var query = base.buildPageQuery(page, pageSize);
  var keyword = text(firstValue(source.keyword, source.keywordText));
  if (keyword) query.keyword = keyword;
  var startDate = normalizeDate(firstValue(source.startDate, source.publishedStart));
  var endDate = normalizeDate(firstValue(source.endDate, source.publishedEnd));
  if (startDate && endDate && startDate > endDate) throw failure('发布日期区间顺序不正确', 40001);
  if (startDate) query.startDate = startDate;
  if (endDate) query.endDate = endDate;
  var eventStart = normalizeDate(firstValue(source.eventStartDate, source.eventFrom));
  var eventEnd = normalizeDate(firstValue(source.eventEndDate, source.eventTo));
  if (eventStart && eventEnd && eventStart > eventEnd) throw failure('事件日期区间顺序不正确', 40001);
  if (eventStart) query.eventStartDate = eventStart;
  if (eventEnd) query.eventEndDate = eventEnd;

  var tagIds = base.normalizeTagIds(firstValue(source.tagIds, source.tagId));
  if (tagIds.length === 1) query.tagId = tagIds[0];
  else if (tagIds.length > 1) query.tagIds = tagIds.join(',');
  var mood = text(source.mood);
  if (mood) query.mood = mood;
  var campusLocation = text(firstValue(source.campusLocation, source.location));
  if (campusLocation) query.campusLocation = campusLocation;
  var media = text(firstValue(source.mediaType, source.media));
  if (media) query.mediaType = mediaType(media);
  var circleId = idString(source.circleId);
  if (circleId) query.circleId = circleId;
  var sortBy = text(source.sortBy);
  if (sortBy) query.sortBy = sortBy;
  var sortOrder = text(source.sortOrder).toLowerCase();
  if (sortOrder === 'asc' || sortOrder === 'desc') query.sortOrder = sortOrder;
  return query;
}

function rating(value) {
  var parsed = Number(value);
  if (!isFinite(parsed) || Math.floor(parsed) !== parsed ||
      parsed < LIMITS.ratingMin || parsed > LIMITS.ratingMax) {
    throw failure('请选择 1–5 星评分', 40001);
  }
  return parsed;
}

function report(targetType, targetId, reason) {
  var type = text(targetType).toUpperCase();
  if (type !== 'POST' && type !== 'COMMENT') throw failure('举报类型无效', 40001);
  var id = idString(targetId);
  if (!id) throw failure('举报对象无效', 40001);
  var detail = text(reason);
  if (!detail || detail.length > LIMITS.reportReason) {
    throw failure('请填写 1–' + LIMITS.reportReason + ' 个字的举报原因', 40001);
  }
  return { targetType: type, targetId: id, reason: detail };
}

// 二级回复：父评论 ID 与回复对象 ID 均为 BIGINT 字符串。
function reply(content, parentCommentId, replyToUserId) {
  var detail = text(content);
  if (!detail || detail.length > 500) throw failure('请输入 1–500 个字符的回复', 40001);
  var parent = idString(parentCommentId);
  if (!parent) throw failure('要回复的评论无效', 40001);
  var payload = { content: detail, parentCommentId: parent };
  var target = idString(replyToUserId);
  if (target) payload.replyToUserId = target;
  return payload;
}

function normalizeComments(raw) {
  var source = raw && Array.isArray(raw.items) ? raw.items : (Array.isArray(raw) ? raw : []);
  var result = [];
  for (var i = 0; i < source.length; i += 1) {
    var item = source[i];
    if (!item || typeof item !== 'object') continue;
    var id = idString(firstValue(item.id, item.commentId));
    if (!id) continue;
    result.push({
      id: id,
      content: text(item.content),
        imageUrls: Array.isArray(item.imageUrls) ? item.imageUrls.filter(url => typeof url === 'string') : [],
      author: base.normalizeAuthor(item.author || item.user),
      createdAt: text(firstValue(item.createdAt, item.created_at)),
      parentCommentId: idString(firstValue(item.parentId, item.parentCommentId, item.parent_id)),
      replyToUserId: idString(firstValue(item.replyToUserId, item.reply_to_user_id)),
      replyToName: text(firstValue(item.replyToName, item.reply_to_name))
    });
  }
  return result;
}

function canDeleteComment(comment, currentUserId) {
  var authorId = comment && comment.author ? comment.author.id : '';
  var selfId = idString(currentUserId);
  return !!(authorId && selfId && authorId === selfId);
}

module.exports = {
  LIMITS: LIMITS,
  VISIBILITIES: VISIBILITIES,
  FEED_TABS: FEED_TABS,
  REACTIONS: REACTIONS,
  failure: failure,
  feedTab: feedTab,
  visibility: visibility,
  reactionType: reactionType,
  mediaType: mediaType,
  normalizeDate: normalizeDate,
  normalizeUnlockAt: normalizeUnlockAt,
  normalizeMedia: normalizeMedia,
  normalizeMediaForPost: normalizeMediaForPost,
  validateDraft: validateDraft,
  toPayload: toPayload,
  scenerySpotId: scenerySpotId,
  normalizeUnlockedStamp: normalizeUnlockedStamp,
  unlockedStampFromResult: unlockedStampFromResult,
  normalizePost: normalizePost,
  normalizeResonances: normalizeResonances,
  buildFeedQuery: buildFeedQuery,
  buildSearchQuery: buildSearchQuery,
  rating: rating,
  report: report,
  reply: reply,
  normalizeComments: normalizeComments,
  canDeleteComment: canDeleteComment
};
