package com.momentsync.admin;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.agent.AgentModelGateway;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import org.springframework.stereotype.Service;

@Service
class AdminAgentService {
    private static final String UNAVAILABLE = "运营助手暂不可用";
    private static final int MAX_TOOL_ROUNDS = 3;
    private static final Duration BRIEF_CACHE_TTL = Duration.ofMinutes(3);
    private static final Pattern TOOL_LOOKUP_INTENT = Pattern.compile(
            "举报|敏感词|违禁词|审计|日志|操作|印记|帖子|评论|趋势|活跃|用户|圈子|话题|风物|概览|统计|数据|多少|有哪些|列表|明细|记录|违规|下架|待处理|热门");
    private static final Pattern ONLY_SENSITIVE = Pattern.compile("敏感词|违禁词");
    private static final Pattern ONLY_AUDIT = Pattern.compile("审计|操作记录|管理员做了|操作日志");
    private static final Pattern ONLY_REPORTS = Pattern.compile("待处理举报|举报明细|举报有哪些|有哪些举报");
    private static final Pattern ONLY_OVERVIEW = Pattern.compile("近\\s*7\\s*天|趋势|活跃|热门话题|热门圈子|大屏|概览");
    private static final Pattern SEARCH_POST_OR_COMMENT = Pattern.compile("搜|找|印记|帖子|评论");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String BRIEF_PROMPT = """
            你是校园管理后台的运营助手。只输出一个 JSON 对象，不使用 Markdown。
            根据给定的大屏统计与今日动态写一段简短、信息密度高的中文摘要（不超过 180 字），
            涵盖用户/今日活跃、今日新增/总印记、待处理举报与活跃风物/热门话题。不能编造数字，不能输出用户隐私。
            格式：{"summary":"..."}
            """;
    private static final String QUERY_PROMPT = """
            你是「拾光同频」管理后台的 AI 运营助手。请用清晰、专业的中文直接回复（不要输出 JSON 或 Markdown 代码块）。
            你有 6 个只读查询工具，可按需调用（支持组合调用）获取真实数据后再回答：
            - get_dashboard_overview：获取平台用户总数、今日活跃、总印记数、近7日趋势、媒体占比、热门话题、活跃圈子、心情分布、举报三态统计与近7日活跃风物。
            - list_reports：查询举报明细（状态/类型/原因/内容摘要）。
            - search_posts：按关键词或状态检索印记。
            - search_comments：按关键词或印记 ID 检索评论。
            - list_audit_logs：查询管理员操作审计日志。
            - list_sensitive_words：查询当前生效的动态敏感词库。
            规则：
            - 所有工具均为只读，绝不声称自己已经执行了删帖、封号、驳回或修改操作。
            - 防幻觉铁律：凡涉及举报明细、敏感词库、审计日志、印记/评论列表或统计数字的问题，即使前文已讨论过相关内容，本轮也必须重新调用工具查询最新真实数据，绝不可凭记忆或历史对话编造词条、ID 或数字。
            - 纯文本排版：使用清晰纯文本分段输出，禁止使用 Markdown 语法（不要出现 **、##、|---|---| 表格或代码块）；条目列举用 1. 或 · 换行。
            - 禁止正文泄露工具名：不要在正文中输出工具函数名或 [来源：...]（界面会自动展示已查询来源）。
            - 回答末尾可附 1 句简明治理建议。
            """;

    private static final List<AgentModelGateway.ToolSpec> TOOLS = List.of(
            new AgentModelGateway.ToolSpec(
                    "get_dashboard_overview",
                    "获取管理后台数据概览全量指标（用户总数、今日活跃、总印记、今日发帖、近7日趋势、热门话题、活跃圈子、媒体占比、心情分布、举报统计与活跃风物）。",
                    Map.of("type", "object", "properties", Map.of())),
            new AgentModelGateway.ToolSpec(
                    "list_reports",
                    "查询举报记录明细（含目标类型、标题、原因、内容摘要与状态）。",
                    Map.of("type", "object", "properties", Map.of(
                            "status", Map.of("type", "string", "enum", List.of("PENDING", "RESOLVED", "REJECTED")),
                            "targetType", Map.of("type", "string", "enum", List.of("POST", "COMMENT")),
                            "limit", Map.of("type", "integer", "description", "1-10，默认10")))),
            new AgentModelGateway.ToolSpec(
                    "search_posts",
                    "按关键词或状态检索平台印记列表（最多10条摘要）。",
                    Map.of("type", "object", "properties", Map.of(
                            "keyword", Map.of("type", "string"),
                            "status", Map.of("type", "string", "enum", List.of("PUBLISHED", "OFFLINE")),
                            "limit", Map.of("type", "integer", "description", "1-10，默认8")))),
            new AgentModelGateway.ToolSpec(
                    "search_comments",
                    "按关键词或印记 ID 检索平台评论列表（最多10条摘要）。",
                    Map.of("type", "object", "properties", Map.of(
                            "keyword", Map.of("type", "string"),
                            "postId", Map.of("type", "string"),
                            "limit", Map.of("type", "integer", "description", "1-10，默认8")))),
            new AgentModelGateway.ToolSpec(
                    "list_audit_logs",
                    "查询最近的管理员操作审计日志。",
                    Map.of("type", "object", "properties", Map.of(
                            "action", Map.of("type", "string", "description", "可选动作过滤，如 POST_STATUS/USER_STATUS/REPORT_RESOLVE"),
                            "limit", Map.of("type", "integer", "description", "1-15，默认10")))),
            new AgentModelGateway.ToolSpec(
                    "list_sensitive_words",
                    "查询当前生效的动态敏感词库词条。",
                    Map.of("type", "object", "properties", Map.of(
                            "limit", Map.of("type", "integer", "description", "1-50，默认30")))));

    private final AdminAgentRepository repository;
    private final AdminDashboard dashboard;
    private final AgentModelGateway model;
    private final ObjectMapper json;
    private volatile CachedBrief cachedBrief;

    AdminAgentService(AdminAgentRepository repository, AdminDashboard dashboard,
            AgentModelGateway model, ObjectMapper json) {
        this.repository = repository;
        this.dashboard = dashboard;
        this.model = model;
        this.json = json;
    }

    Brief brief() {
        return brief(false);
    }

    Brief brief(boolean forceRefresh) {
        Instant instant = Instant.now();
        CachedBrief current = cachedBrief;
        if (!forceRefresh && current != null && instant.isBefore(current.expiresAt())) {
            return current.brief();
        }
        LocalDateTime now = PostVisibility.now();
        AdminAgentRepository.Stats stats = repository.stats(now);
        AdminDashboard.Dashboard overview = dashboard.read();
        String summary = null;
        try {
            JsonNode output = model.completeFast(BRIEF_PROMPT, Map.of(
                    "stats", stats,
                    "overview", overview,
                    "reportTypes", repository.pendingReportTypes()), UNAVAILABLE);
            summary = summary(output, 600);
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        if (summary == null) {
            return new Brief(fallback(stats, overview), stats, now.format(TIME), "FALLBACK");
        }
        Brief result = new Brief(summary, stats, now.format(TIME), "LLM");
        cachedBrief = new CachedBrief(result, instant.plus(BRIEF_CACHE_TTL));
        return result;
    }

    void clearBriefCache() {
        cachedBrief = null;
    }

    QueryResult query(JsonNode body) {
        if (!body.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
        String question = RequestValues.text(body, "question", 500, true);
        List<Map<String, Object>> history = parseHistory(body.path("history"));
        LocalDateTime now = PostVisibility.now();

        try {
            PrefetchedQuery prefetched = prefetchSingleIntent(now, question);
            if (prefetched != null) {
                String prompt = "管理员问题：" + question
                        + "\n\n系统已为你查询到的最新真实数据（请直接据此回答，禁止编造未出现的数据）：\n"
                        + prefetched.payloadJson();
                String raw = model.completeText(QUERY_PROMPT, history, prompt, UNAVAILABLE);
                String answer = unwrapAnswer(raw);
                if (answer != null && !answer.isEmpty()) {
                    List<String> toolsUsed = List.of(prefetched.toolName());
                    return new QueryResult(answer, "LLM", buildLinks(toolsUsed), toolsUsed);
                }
            } else {
                boolean requireTool = requiresToolLookup(question);
                var loop = model.chatWithTools(QUERY_PROMPT, history, question, TOOLS,
                        (name, args) -> executeTool(now, name, args), MAX_TOOL_ROUNDS, requireTool, UNAVAILABLE);
                String answer = unwrapAnswer(loop.content());
                if (answer != null && !answer.isEmpty()) {
                    List<String> toolsUsed = loop.toolsUsed().stream().distinct().toList();
                    return new QueryResult(answer, "LLM", buildLinks(toolsUsed), toolsUsed);
                }
            }
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }

        AdminAgentRepository.Stats stats = repository.stats(now);
        AdminDashboard.Dashboard overview = dashboard.read();
        List<AdminAgentRepository.ReportTypeCount> reportTypes = repository.pendingReportTypes();
        return new QueryResult(
                fallbackQuery(question, overview, stats, reportTypes),
                "FALLBACK",
                fallbackLinks(question),
                List.of());
    }

    private PrefetchedQuery prefetchSingleIntent(LocalDateTime now, String question) {
        boolean sensitive = ONLY_SENSITIVE.matcher(question).find();
        boolean audit = ONLY_AUDIT.matcher(question).find();
        boolean reports = ONLY_REPORTS.matcher(question).find();
        boolean overview = ONLY_OVERVIEW.matcher(question).find();
        boolean postOrComment = SEARCH_POST_OR_COMMENT.matcher(question).find();
        int matched = (sensitive ? 1 : 0) + (audit ? 1 : 0) + (reports ? 1 : 0) + (overview ? 1 : 0);
        if (matched != 1 || postOrComment) return null;

        if (sensitive) {
            return new PrefetchedQuery("list_sensitive_words",
                    toJson(Map.of("words", repository.listActiveSensitiveWords(30))));
        }
        if (audit) {
            return new PrefetchedQuery("list_audit_logs",
                    toJson(Map.of("items", repository.listAuditLogs("", 10))));
        }
        if (reports) {
            return new PrefetchedQuery("list_reports",
                    toJson(Map.of("items", repository.listReports("PENDING", "", 10))));
        }
        return new PrefetchedQuery("get_dashboard_overview", toJson(Map.of(
                "overview", dashboard.read(),
                "today", repository.stats(now),
                "pendingReportTypes", repository.pendingReportTypes())));
    }

    private record CachedBrief(Brief brief, Instant expiresAt) {}
    private record PrefetchedQuery(String toolName, String payloadJson) {}

    private String executeTool(LocalDateTime now, String name, JsonNode args) {
        return switch (name) {
            case "get_dashboard_overview" -> toJson(Map.of(
                    "overview", dashboard.read(),
                    "today", repository.stats(now),
                    "pendingReportTypes", repository.pendingReportTypes()));
            case "list_reports" -> toJson(Map.of(
                    "items", repository.listReports(text(args, "status", 20),
                            text(args, "targetType", 20), intArg(args, "limit", 10))));
            case "search_posts" -> toJson(Map.of(
                    "items", repository.searchPosts(text(args, "keyword", 100),
                            text(args, "status", 20), intArg(args, "limit", 8))));
            case "search_comments" -> {
                Long postId = longArg(args, "postId");
                yield toJson(Map.of("items", repository.searchComments(
                        text(args, "keyword", 100), postId, intArg(args, "limit", 8))));
            }
            case "list_audit_logs" -> toJson(Map.of(
                    "items", repository.listAuditLogs(text(args, "action", 40), intArg(args, "limit", 10))));
            case "list_sensitive_words" -> toJson(Map.of(
                    "words", repository.listActiveSensitiveWords(intArg(args, "limit", 30))));
            default -> toJson(Map.of("error", "未知工具：" + name));
        };
    }

    private String unwrapAnswer(String raw) {
        if (raw == null) return null;
        String stripped = AgentModelGateway.stripJsonFence(raw);
        if (stripped.startsWith("{")) {
            try {
                JsonNode node = json.readTree(stripped);
                if (node.isObject() && node.has("summary")) {
                    return summary(node, 1200);
                }
                return null;
            } catch (JsonProcessingException ignored) {
                return null;
            }
        }
        String text = AgentModelGateway.sanitizePlainReply(raw);
        if (text.isEmpty() || text.codePointCount(0, text.length()) > 1200) return null;
        return text;
    }

    static boolean requiresToolLookup(String question) {
        if (question == null || question.isBlank()) return false;
        return TOOL_LOOKUP_INTENT.matcher(question).find();
    }

    private static List<Map<String, Object>> parseHistory(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return List.of();
        if (!node.isArray()) throw ApiException.invalid("history 须为数组");
        List<Map<String, Object>> turns = new ArrayList<>();
        int start = Math.max(0, node.size() - 6);
        for (int i = start; i < node.size(); i++) {
            JsonNode item = node.get(i);
            String role = text(item, "role", 12);
            String content = text(item, "content", 1000);
            if (Set.of("user", "assistant").contains(role) && !content.isEmpty()) {
                turns.add(Map.of("role", role, "content", content));
            }
        }
        return turns;
    }

    private static List<ActionLink> buildLinks(List<String> toolsUsed) {
        var links = new LinkedHashMap<String, ActionLink>();
        for (String tool : toolsUsed) {
            switch (tool) {
                case "list_reports" -> links.putIfAbsent("/reports", new ActionLink("去举报审核", "/reports"));
                case "search_posts" -> links.putIfAbsent("/posts", new ActionLink("去内容管理", "/posts"));
                case "search_comments" -> links.putIfAbsent("/comments", new ActionLink("去评论治理", "/comments"));
                case "list_audit_logs", "list_sensitive_words" ->
                        links.putIfAbsent("/security", new ActionLink("去敏感词与日志", "/security"));
                case "get_dashboard_overview" ->
                        links.putIfAbsent("/", new ActionLink("查看数据概览", "/"));
                default -> {}
            }
            if (links.size() >= 2) break;
        }
        return List.copyOf(links.values());
    }

    private static List<ActionLink> fallbackLinks(String question) {
        String text = question.toLowerCase(Locale.ROOT);
        if (text.contains("举报")) return List.of(new ActionLink("去举报审核", "/reports"));
        if (text.contains("敏感词") || text.contains("日志")) return List.of(new ActionLink("去敏感词与日志", "/security"));
        if (text.contains("评论")) return List.of(new ActionLink("去评论治理", "/comments"));
        if (text.contains("风物")) return List.of(new ActionLink("去校园风物库", "/scenery"));
        return List.of();
    }

    private static String fallbackQuery(String question, AdminDashboard.Dashboard overview,
            AdminAgentRepository.Stats stats, List<AdminAgentRepository.ReportTypeCount> reportTypes) {
        String text = question.toLowerCase(Locale.ROOT);
        if (text.contains("举报")) {
            String breakdown = reportTypes.stream()
                    .map(type -> ("COMMENT".equals(type.targetType()) ? "评论" : "印记") + " " + type.count() + " 条")
                    .collect(Collectors.joining("，"));
            return "当前待处理举报 " + stats.pendingReports() + " 条"
                    + (breakdown.isEmpty() ? "。" : "；" + breakdown + "。");
        }
        if (text.contains("用户") || text.contains("活跃")) {
            return "当前平台共 " + overview.userCount() + " 位用户，今日活跃 " + overview.activeToday()
                    + " 人，今日新增印记 " + stats.todayPosts() + " 条。";
        }
        if (text.contains("印记") || text.contains("发帖")) {
            return "平台现有印记 " + overview.postCount() + " 条，今日新增 " + stats.todayPosts() + " 条。";
        }
        if (text.contains("话题") || text.contains("圈子")) {
            String topics = overview.popularTopics().stream().limit(3)
                    .map(b -> b.name() + "（" + b.value() + "）").collect(Collectors.joining("、"));
            String circles = overview.activeCircles().stream().limit(3)
                    .map(b -> b.name() + "（" + b.value() + "）").collect(Collectors.joining("、"));
            return "近 7 日热门话题：" + (topics.isEmpty() ? "暂无" : topics)
                    + "；活跃圈子：" + (circles.isEmpty() ? "暂无" : circles) + "。";
        }
        if (text.contains("风物")) {
            if (stats.activeSpots().isEmpty()) return "近 7 日暂无活跃风物。";
            String spots = stats.activeSpots().stream()
                    .map(spot -> spot.name() + "（" + spot.postCount() + " 条）")
                    .collect(Collectors.joining("，"));
            return "近 7 日活跃风物：" + spots + "。";
        }
        return fallback(stats, overview);
    }

    private static String summary(JsonNode output, int limit) {
        if (output == null || !output.isObject()) return null;
        JsonNode value = output.path("summary");
        if (!value.isTextual()) return null;
        String text = value.textValue().strip();
        if (text.isEmpty() || text.codePointCount(0, text.length()) > limit) return null;
        return text;
    }

    private static String fallback(AdminAgentRepository.Stats stats, AdminDashboard.Dashboard overview) {
        String active = stats.activeSpots().isEmpty()
                ? "近 7 日暂无活跃风物"
                : "近 7 日最活跃的是 " + stats.activeSpots().get(0).name()
                + "（" + stats.activeSpots().get(0).postCount() + " 条）";
        return "平台共 " + overview.userCount() + " 位用户（今日活跃 " + overview.activeToday()
                + " 人），印记 " + overview.postCount() + " 条（今日新增 " + stats.todayPosts()
                + " 条），待处理举报 " + stats.pendingReports() + " 条；" + active + "。";
    }

    private static String text(JsonNode node, String field, int limit) {
        if (node == null || !node.isObject()) return "";
        JsonNode value = node.path(field);
        if (!value.isTextual()) return "";
        String s = value.textValue().strip();
        return s.codePointCount(0, s.length()) > limit
                ? s.substring(0, s.offsetByCodePoints(0, limit)) : s;
    }

    private static int intArg(JsonNode node, String field, int fallback) {
        JsonNode value = node.path(field);
        return value.isIntegralNumber() && value.canConvertToInt() ? value.intValue() : fallback;
    }

    private static Long longArg(JsonNode node, String field) {
        JsonNode value = node.path(field);
        String raw = value.isTextual() ? value.textValue().strip()
                : (value.isIntegralNumber() ? value.asText() : "");
        if (raw.isEmpty()) return null;
        try {
            long id = Long.parseLong(raw);
            return id > 0 ? id : null;
        } catch (NumberFormatException ignored) {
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

    record Brief(String summary, AdminAgentRepository.Stats stats, String generatedAt, String source) {}
    record ActionLink(String label, String path) {}
    record QueryResult(String summary, String source, List<ActionLink> links, List<String> toolsUsed) {}
}
