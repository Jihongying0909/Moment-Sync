package com.momentsync.agent;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.config.CampusOptions;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
class AgentChat {
    private static final String UNAVAILABLE = "拾光助手暂不可用";
    private static final int MAX_TOOL_ROUNDS = 3;
    private static final Pattern PURE_REWRITE_OR_GREETING = Pattern.compile(
            "(换个|换一个|改个|改一下|再改).*(标题|名字|简介|文案)|润色|重写|^(你好|嗨|hi|hello|谢谢|在吗|晚安|早安)[！!。,.~～\\s]*$",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern TOOL_LOOKUP_INTENT = Pattern.compile(
            "印记|记录|帖子|发过|写过|日记|同频|同学|搭子|好友|风物|赏花|花信|出片|打卡|机位|落日|晚霞|图书馆|猫|故事集|策展|整理");
    private static final Pattern ONLY_SIMILAR = Pattern.compile("同频|找.*同学|兴趣.*同学|搭子");
    private static final Pattern ONLY_SCENERY = Pattern.compile("当季风物|校园风物|赏花|拍照机位|出片");
    private static final Pattern POST_OR_STORY = Pattern.compile("印记|记录|帖子|故事集|策展|整理|发过|写过|日记");
    private static final Pattern MONTH_PATTERN = Pattern.compile("(1[0-2]|[1-9])\\s*月");

    private static final List<ModelClient.ToolSpec> TOOLS = List.of(
            new ModelClient.ToolSpec(
                    "search_posts",
                    "检索当前用户可见的校园印记。支持关键词、是否仅本人、标签、圈子、心情、地点、日期范围与媒体类型。整理故事集前必须先用 mineOnly=true 搜索本人印记。",
                    Map.of(
                            "type", "object",
                            "properties", Map.ofEntries(
                                    Map.entry("keyword", Map.of("type", "string", "description", "单个核心关键词，不要拼接“或”")),
                                    Map.entry("mineOnly", Map.of("type", "boolean", "description", "明确找自己发的记录或整理故事集时设为 true")),
                                    Map.entry("tagId", Map.of("type", "string", "description", "可用标签 ID 字符串")),
                                    Map.entry("circleId", Map.of("type", "string", "description", "用户已加入的圈子 ID 字符串")),
                                    Map.entry("mood", Map.of("type", "string", "description", "可选心情值")),
                                    Map.entry("campusLocation", Map.of("type", "string", "description", "可选校园地点")),
                                    Map.entry("mediaType", Map.of("type", "string", "enum", List.of("TEXT", "IMAGE", "VIDEO"))),
                                    Map.entry("createdFrom", Map.of("type", "string", "description", "发布起始日期 yyyy-MM-dd")),
                                    Map.entry("createdTo", Map.of("type", "string", "description", "发布截止日期 yyyy-MM-dd")),
                                    Map.entry("eventFrom", Map.of("type", "string", "description", "事件起始日期 yyyy-MM-dd")),
                                    Map.entry("eventTo", Map.of("type", "string", "description", "事件截止日期 yyyy-MM-dd"))))),
            new ModelClient.ToolSpec(
                    "find_similar_users",
                    "查找与当前用户兴趣同频的校园同学（基于公开标签、圈子、地点与互动）。",
                    Map.of("type", "object", "properties", Map.of())),
            new ModelClient.ToolSpec(
                    "recommend_scenery",
                    "查询深圳大学当季校园风物打卡点位与拍照机位建议（粤海/丽湖校区）。",
                    Map.of(
                            "type", "object",
                            "properties", Map.of(
                                    "campus", Map.of("type", "string", "enum", List.of("YUEHAI", "LIHU"),
                                            "description", "校区，用户未指定时可省略"),
                                    "month", Map.of("type", "integer", "description", "月份 1-12，默认当前月份")))),
            new ModelClient.ToolSpec(
                    "build_story_draft",
                    "根据 search_posts(mineOnly=true) 已查到的本人印记 ID，生成私密故事集策展草稿（不会自动保存，需用户在界面确认）。",
                    Map.of(
                            "type", "object",
                            "properties", Map.of(
                                    "title", Map.of("type", "string", "description", "贴合印记真实内容的故事集标题，最多100字"),
                                    "description", Map.of("type", "string", "description", "基于真实印记内容的策展简介，最多500字"),
                                    "postIds", Map.of("type", "array", "items", Map.of("type", "string"),
                                            "description", "要收录的本人印记 ID 字符串数组")),
                            "required", List.of("title", "postIds"))));

    private final ModelClient model;
    private final ObjectProvider<AgentSearch> search;
    private final ObjectProvider<AgentRecommendation> recommendations;
    private final AgentResults results;
    private final ScenerySeasonService scenery;
    private final CampusOptions campus;
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    AgentChat(ModelClient model, ObjectProvider<AgentSearch> search,
            ObjectProvider<AgentRecommendation> recommendations, AgentResults results,
            ScenerySeasonService scenery, CampusOptions campus, JdbcClient jdbc, ObjectMapper json) {
        this.model = model;
        this.search = search;
        this.recommendations = recommendations;
        this.results = results;
        this.scenery = scenery;
        this.campus = campus;
        this.jdbc = jdbc;
        this.json = json;
    }

    Result chat(long viewer, ChatInput input) {
        LocalDate today = PostVisibility.now().toLocalDate();
        String system = buildSystemPrompt(viewer, today);
        List<Map<String, Object>> history = input.history().stream()
                .map(turn -> Map.<String, Object>of("role", turn.role(), "content", turn.content()))
                .toList();

        var state = new TurnState();
        String prefetched = tryPrefetchSingleIntent(viewer, today, input.message(), state);
        if (prefetched != null) {
            String prompt = "用户提问：" + input.message()
                    + "\n\n系统已为你查询到的最新真实数据（请直接据此用温暖自然中文回复，禁止编造未出现的内容）：\n"
                    + prefetched;
            String raw = model.completeText(system, history, prompt, UNAVAILABLE);
            ChatPlan.Intent intent = deriveIntent(state);
            return new Result(ModelClient.sanitizePlainReply(raw), intent,
                    List.copyOf(state.posts.values()), List.copyOf(state.users.values()),
                    state.storyDraft, false, List.copyOf(state.spots.values()));
        }

        boolean requireTool = requiresToolLookup(input.message());
        var loop = model.chatWithTools(system, history, input.message(), TOOLS,
                (name, args) -> executeTool(viewer, today, name, args, state),
                MAX_TOOL_ROUNDS, requireTool, UNAVAILABLE);

        if (loop.toolsUsed().isEmpty()) {
            Result legacy = tryLegacyPlan(viewer, loop.content());
            if (legacy != null) return legacy;
        }

        ChatPlan.Intent intent = deriveIntent(state);
        List<AgentResults.Post> posts = List.copyOf(state.posts.values());
        List<AgentResults.SimilarUser> users = List.copyOf(state.users.values());
        List<ScenerySeasonService.SpotView> spots = List.copyOf(state.spots.values());
        String reply = ModelClient.sanitizePlainReply(loop.content());
        return new Result(reply, intent, posts, users, state.storyDraft, false, spots);
    }

    private String tryPrefetchSingleIntent(long viewer, LocalDate today, String message, TurnState state) {
        if (message == null || message.isBlank()) return null;
        if (POST_OR_STORY.matcher(message).find()) return null;
        boolean similar = ONLY_SIMILAR.matcher(message).find();
        boolean sceneryOnly = ONLY_SCENERY.matcher(message).find();
        if (similar == sceneryOnly) return null;

        if (similar) {
            return runSimilarTool(viewer, state);
        }
        String campusArg = message.contains("丽湖") ? "LIHU" : (message.contains("粤海") ? "YUEHAI" : "");
        var matcher = MONTH_PATTERN.matcher(message);
        int month = matcher.find() ? Integer.parseInt(matcher.group(1)) : today.getMonthValue();
        var spots = scenery.findSpots(campusArg, month, 3);
        for (var spot : spots) {
            state.spots.putIfAbsent(spot.id(), spot);
        }
        return toJson(Map.of("month", month, "count", spots.size(), "spots", spots));
    }

    static boolean requiresToolLookup(String message) {
        if (message == null || message.isBlank()) return false;
        String text = message.strip();
        boolean hasLookup = TOOL_LOOKUP_INTENT.matcher(text).find();
        if (!hasLookup && PURE_REWRITE_OR_GREETING.matcher(text).find()) {
            return false;
        }
        return hasLookup;
    }

    private String executeTool(long viewer, LocalDate today, String name, JsonNode args, TurnState state) {
        return switch (name) {
            case "search_posts" -> runSearchTool(viewer, args, state);
            case "find_similar_users" -> runSimilarTool(viewer, state);
            case "recommend_scenery" -> runSceneryTool(today, args, state);
            case "build_story_draft" -> runStoryDraftTool(viewer, args, state);
            default -> toJson(Map.of("error", "未知工具：" + name));
        };
    }

    private String runSearchTool(long viewer, JsonNode args, TurnState state) {
        String unavailable = "印记搜索暂不可用";
        AgentSearch query = search.getIfAvailable();
        if (query == null) throw ModelClient.unavailable(unavailable);

        AgentSearch.Criteria criteria = parseCriteria(args, false);
        boolean relaxed = false;
        List<AgentResults.Post> found = readQuery(
                () -> results.readablePosts(query.find(viewer, criteria, AgentResults.LIMIT), viewer, criteria.mineOnly()),
                unavailable);

        // Relax multi-word keywords (e.g. "图书馆或晚霞") if strict match yields nothing.
        if (found.isEmpty() && !criteria.keyword().isEmpty()) {
            String[] parts = criteria.keyword().split("[或、,，\\s]+");
            if (parts.length > 1) {
                var merged = new LinkedHashMap<String, AgentResults.Post>();
                int tried = 0;
                for (String part : parts) {
                    String term = part.strip();
                    if (term.isEmpty() || tried >= 3) continue;
                    tried++;
                    var sub = criteriaWith(criteria, term, criteria.mood(), criteria.campusLocation());
                    var subPosts = readQuery(
                            () -> results.readablePosts(query.find(viewer, sub, AgentResults.LIMIT), viewer, sub.mineOnly()),
                            unavailable);
                    for (var post : subPosts) {
                        if (merged.size() >= AgentResults.LIMIT) break;
                        merged.putIfAbsent(post.id(), post);
                    }
                }
                if (!merged.isEmpty()) {
                    found = List.copyOf(merged.values());
                    relaxed = true;
                }
            }
        }

        // Relax overly strict mood/location filters when keyword itself is present.
        if (found.isEmpty() && !criteria.keyword().isEmpty()
                && (!criteria.mood().isEmpty() || !criteria.campusLocation().isEmpty())) {
            var looser = criteriaWith(criteria, criteria.keyword(), "", "");
            var loosePosts = readQuery(
                    () -> results.readablePosts(query.find(viewer, looser, AgentResults.LIMIT), viewer, looser.mineOnly()),
                    unavailable);
            if (!loosePosts.isEmpty()) {
                found = loosePosts;
                relaxed = true;
            }
        }

        for (var post : found) {
            if (state.posts.size() >= AgentResults.LIMIT) break;
            state.posts.putIfAbsent(post.id(), post);
        }
        return toJson(Map.of("count", found.size(), "relaxed", relaxed, "posts", found));
    }

    private String runSimilarTool(long viewer, TurnState state) {
        String unavailable = "同频推荐暂不可用";
        var lookup = recommendations.getIfAvailable();
        if (lookup == null) throw ModelClient.unavailable(unavailable);
        var users = readQuery(() -> results.activeMatches(lookup.find(viewer, AgentResults.LIMIT), viewer), unavailable);
        for (var user : users) {
            if (state.users.size() >= AgentResults.LIMIT) break;
            state.users.putIfAbsent(user.userId(), user);
        }
        return toJson(Map.of("count", users.size(), "users", users));
    }

    private String runSceneryTool(LocalDate today, JsonNode args, TurnState state) {
        String campusArg = text(args, "campus", 16);
        int month = args.has("month") && args.get("month").isIntegralNumber()
                ? args.get("month").intValue() : today.getMonthValue();
        var spots = scenery.findSpots(campusArg, month, 3);
        for (var spot : spots) {
            state.spots.putIfAbsent(spot.id(), spot);
        }
        return toJson(Map.of("month", month, "count", spots.size(), "spots", spots));
    }

    private String runStoryDraftTool(long viewer, JsonNode args, TurnState state) {
        String title = text(args, "title", 100);
        String description = text(args, "description", 500);
        if (title.isEmpty()) return toJson(Map.of("error", "故事集标题不能为空"));

        List<Long> candidateIds = new ArrayList<>();
        JsonNode idsNode = args.path("postIds");
        if (idsNode.isArray()) {
            for (JsonNode idNode : idsNode) {
                String raw = idNode.isTextual() ? idNode.textValue().strip()
                        : (idNode.isIntegralNumber() ? idNode.asText() : "");
                if (raw.isEmpty()) continue;
                try {
                    long parsed = Long.parseLong(raw);
                    if (parsed > 0) candidateIds.add(parsed);
                } catch (NumberFormatException ignored) {
                    // Ignore malformed IDs.
                }
            }
        }
        if (candidateIds.isEmpty()) {
            return toJson(Map.of("error", "postIds 不能为空，请先调用 search_posts(mineOnly=true) 获取本人印记 ID"));
        }

        var ownedPosts = readQuery(() -> results.readablePosts(candidateIds, viewer, true), "故事集草稿暂不可用");
        if (ownedPosts.isEmpty()) {
            return toJson(Map.of("error", "只能收录当前用户自己的可见印记，请先用 mineOnly=true 搜索本人印记"));
        }
        for (var post : ownedPosts) {
            state.posts.putIfAbsent(post.id(), post);
        }
        var draftPosts = ownedPosts.stream().map(post -> new DraftPost(post.id(), post.title())).toList();
        state.storyDraft = new StoryDraft(title, description, "PRIVATE",
                draftPosts.stream().map(DraftPost::id).toList(), draftPosts);
        return toJson(Map.of("ok", true, "title", title, "count", draftPosts.size(), "posts", draftPosts));
    }

    private Result tryLegacyPlan(long viewer, String content) {
        String stripped = ModelClient.stripJsonFence(content);
        if (!stripped.startsWith("{")) return null;
        try {
            JsonNode node = json.readTree(stripped);
            if (!node.isObject() || !node.has("intent")) return null;
            var plan = ChatPlan.from(new ModelOutput(node, UNAVAILABLE));
            return switch (plan.intent()) {
                case SEARCH, STORY_DRAFT -> legacyPosts(viewer, plan);
                case SIMILAR_USERS -> legacySimilarUsers(viewer, plan.intent());
                case SCENERY -> {
                    var spots = scenery.findSpots("", PostVisibility.now().getMonthValue(), 3);
                    String reply = spots.isEmpty() ? "本月暂无当季风物推荐。"
                            : "为你找到 " + spots.size() + " 处当季风物。";
                    yield new Result(reply, ChatPlan.Intent.SCENERY, List.of(), List.of(), null, false, spots);
                }
                case GENERAL -> {
                    if (plan.reply().isEmpty()) throw ModelClient.unavailable(UNAVAILABLE);
                    yield new Result(plan.reply(), plan.intent(), List.of(), List.of(), null, false, List.of());
                }
            };
        } catch (JsonProcessingException ignored) {
            return null;
        }
    }

    private Result legacyPosts(long viewer, ChatPlan plan) {
        boolean story = plan.intent() == ChatPlan.Intent.STORY_DRAFT;
        String unavailable = story ? "故事集草稿暂不可用" : "印记搜索暂不可用";
        AgentSearch query = search.getIfAvailable();
        if (query == null) throw ModelClient.unavailable(unavailable);
        var posts = readQuery(() -> results.readablePosts(query.find(viewer, plan.criteria(), AgentResults.LIMIT),
                viewer, plan.criteria().mineOnly()), unavailable);
        if (posts.isEmpty()) {
            return new Result("没找到符合条件的印记。", plan.intent(), posts, List.of(), null, false, List.of());
        }
        StoryDraft draft = null;
        String reply = "找到了 " + posts.size() + " 条印记。";
        if (story) {
            if (plan.title().isEmpty()) throw ModelClient.unavailable(UNAVAILABLE);
            var draftPosts = posts.stream().map(post -> new DraftPost(post.id(), post.title())).toList();
            draft = new StoryDraft(plan.title(), plan.description(), "PRIVATE",
                    draftPosts.stream().map(DraftPost::id).toList(), draftPosts);
            reply = "已选出 " + draftPosts.size() + " 条印记，看看这个故事集草稿。";
        }
        return new Result(reply, plan.intent(), posts, List.of(), draft, false, List.of());
    }

    private Result legacySimilarUsers(long viewer, ChatPlan.Intent intent) {
        String unavailable = "同频推荐暂不可用";
        var lookup = recommendations.getIfAvailable();
        if (lookup == null) throw ModelClient.unavailable(unavailable);
        var users = readQuery(() -> results.activeMatches(lookup.find(viewer, AgentResults.LIMIT), viewer), unavailable);
        String reply = users.isEmpty() ? "暂时没有符合条件的同频用户。" : "找到了 " + users.size() + " 位同频用户。";
        return new Result(reply, intent, List.of(), users, null, false, List.of());
    }

    private String buildSystemPrompt(long viewer, LocalDate today) {
        String tags = campus.tags().stream()
                .map(t -> t.id() + ":" + t.name())
                .collect(Collectors.joining(", "));
        String moods = String.join(", ", campus.moods());
        String locations = String.join(", ", campus.locations());
        String circles = jdbc.sql("""
                SELECT c.id,c.name FROM circle c JOIN circle_member m ON m.circle_id=c.id
                WHERE c.status='ACTIVE' AND m.user_id=:viewer ORDER BY c.id
                """).param("viewer", viewer)
                .query((rs, row) -> rs.getString("id") + ":" + rs.getString("name"))
                .list().stream().collect(Collectors.joining(", "));
        return """
                你是「拾光同频」的校园记忆向导「小拾」，用温暖、自然、简洁的中文手账口吻回复（不要输出 JSON 或 Markdown 代码块）。
                今天是 %s（当前 %d 月）。
                系统可用标签（id:名称）：[%s]
                系统可用心情：[%s]
                系统可用校园地点：[%s]
                当前用户已加入圈子（id:名称）：[%s]

                工具使用规范（所有工具均为只读，写操作由用户在界面确认）：
                1. 找印记、回顾校园记录时调用 search_posts；关键词传单个核心词（不要拼接“或”），明确找本人记录时传 mineOnly=true。
                2. 整理/策展故事集时，必须先调用 search_posts(mineOnly=true) 看到真实本人印记，再基于真实内容调用 build_story_draft（不要编造印记 ID）。
                3. 寻找同频同学/搭子时调用 find_similar_users。
                4. 询问当季风物、赏花、拍照机位或校园角落时调用 recommend_scenery。
                5. 复合问题可同时或分步调用多个工具。
                6. 若工具返回 relaxed=true，可自然说明已帮你放宽部分筛选条件；若查无结果，温和给出下一步建议。

                严格输出纪律：
                - 防幻觉铁律：凡回答涉及具体校园印记、同频同学、当季风物或故事集内容时，即使前文对话提到过，本轮也必须重新调用对应工具获取最新真实数据，严禁凭历史对话猜测或编造不存在的标题、日期或同学。
                - 纯文本排版：使用自然中文短段落输出，禁止使用 Markdown 语法（不要出现 **、##、|---|---| 表格或代码块）；列举条目时直接用 1. 或 · 换行。
                - 禁止泄露内部实现：严禁在回复中出现工具函数名（如 search_posts、find_similar_users）、[来源：...] 标签或 #201 这类内部帖子编号，也不要复述“先搜 XX 没搜到再改按 YY 搜”的检索过程。
                """.formatted(today, today.getMonthValue(), tags, moods, locations,
                circles.isEmpty() ? "无" : circles);
    }

    private static ChatPlan.Intent deriveIntent(TurnState state) {
        if (state.storyDraft != null) return ChatPlan.Intent.STORY_DRAFT;
        if (!state.spots.isEmpty() && state.posts.isEmpty() && state.users.isEmpty()) return ChatPlan.Intent.SCENERY;
        if (!state.posts.isEmpty()) return ChatPlan.Intent.SEARCH;
        if (!state.users.isEmpty()) return ChatPlan.Intent.SIMILAR_USERS;
        return ChatPlan.Intent.GENERAL;
    }

    private static AgentSearch.Criteria parseCriteria(JsonNode args, boolean forceOwn) {
        boolean mineOnly = forceOwn || (args.has("mineOnly") && args.get("mineOnly").asBoolean(false));
        String media = text(args, "mediaType", 10);
        if (!media.isEmpty() && !Set.of("TEXT", "IMAGE", "VIDEO").contains(media)) media = "";
        LocalDate createdFrom = date(text(args, "createdFrom", 10));
        LocalDate createdTo = date(text(args, "createdTo", 10));
        LocalDate eventFrom = date(text(args, "eventFrom", 10));
        LocalDate eventTo = date(text(args, "eventTo", 10));
        if (createdFrom != null && createdTo != null && createdFrom.isAfter(createdTo)) {
            createdFrom = null;
            createdTo = null;
        }
        if (eventFrom != null && eventTo != null && eventFrom.isAfter(eventTo)) {
            eventFrom = null;
            eventTo = null;
        }
        return new AgentSearch.Criteria(
                text(args, "keyword", 100), mineOnly,
                null, id(text(args, "tagId", 19)), id(text(args, "circleId", 19)),
                createdFrom, createdTo, eventFrom, eventTo,
                text(args, "mood", 30), text(args, "campusLocation", 100), media);
    }

    private static AgentSearch.Criteria criteriaWith(AgentSearch.Criteria base, String keyword, String mood, String location) {
        return new AgentSearch.Criteria(keyword, base.mineOnly(), base.authorId(), base.tagId(), base.circleId(),
                base.createdFrom(), base.createdTo(), base.eventFrom(), base.eventTo(), mood, location, base.mediaType());
    }

    private static String text(JsonNode node, String field, int limit) {
        JsonNode value = node.path(field);
        if (!value.isTextual()) return "";
        String s = value.textValue().strip();
        return s.codePointCount(0, s.length()) > limit
                ? s.substring(0, s.offsetByCodePoints(0, limit)) : s;
    }

    private static Long id(String value) {
        if (value == null || value.isEmpty()) return null;
        try {
            long parsed = Long.parseLong(value);
            return parsed > 0 ? parsed : null;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static LocalDate date(String value) {
        if (value == null || value.isEmpty()) return null;
        try {
            return LocalDate.parse(value);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private String toJson(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException ignored) {
            return "{}";
        }
    }

    private static <T> T readQuery(Supplier<T> query, String unavailable) {
        try {
            return query.get();
        } catch (TransientDataAccessException | DataAccessResourceFailureException exception) {
            throw ModelClient.unavailable(unavailable);
        } catch (ApiException exception) {
            if (exception.status() != 503) throw exception;
            throw ModelClient.unavailable(unavailable);
        }
    }

    private static final class TurnState {
        final Map<String, AgentResults.Post> posts = new LinkedHashMap<>();
        final Map<String, AgentResults.SimilarUser> users = new LinkedHashMap<>();
        final Map<String, ScenerySeasonService.SpotView> spots = new LinkedHashMap<>();
        StoryDraft storyDraft;
    }

    record Result(String reply, ChatPlan.Intent intent, List<AgentResults.Post> posts,
                  List<AgentResults.SimilarUser> similarUsers, StoryDraft storyDraft, boolean fallbackMode,
                  List<ScenerySeasonService.SpotView> scenerySpots) {}
    record StoryDraft(String title, String description, String visibility, List<String> postIds, List<DraftPost> posts) {}
    record DraftPost(String id, String title) {}
}
