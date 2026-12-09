package com.momentsync.admin;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.agent.AgentModelGateway;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import org.springframework.stereotype.Service;

@Service
class AdminAgentService {
    private static final String UNAVAILABLE = "运营助手暂不可用";
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String BRIEF_PROMPT = """
            你是校园管理后台的运营助手。只输出一个 JSON 对象，不使用 Markdown。
            根据统计数字写一段简短中文摘要，不能编造数字，不能输出用户隐私。
            格式：{"summary":"..."}
            """;
    private static final String QUERY_PROMPT = """
            你是校园管理后台的运营助手。只输出一个 JSON 对象，不使用 Markdown。
            只使用给定的统计数字和举报分类回答，不能编造数字，不能输出用户隐私或印记正文。
            问题超出运营数据范围时，summary 说明只能回答运营数据。
            格式：{"summary":"..."}
            """;

    private final AdminAgentRepository repository;
    private final AgentModelGateway model;

    AdminAgentService(AdminAgentRepository repository, AgentModelGateway model) {
        this.repository = repository;
        this.model = model;
    }

    Brief brief() {
        LocalDateTime now = PostVisibility.now();
        AdminAgentRepository.Stats stats = repository.stats(now);
        String summary = null;
        try {
            JsonNode output = model.completeFast(BRIEF_PROMPT, Map.of("stats", stats), UNAVAILABLE);
            summary = summary(output, 600);
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        return summary == null
                ? new Brief(fallback(stats), stats, now.format(TIME), "FALLBACK")
                : new Brief(summary, stats, now.format(TIME), "LLM");
    }

    QueryResult query(JsonNode body) {
        if (!body.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
        String question = RequestValues.text(body, "question", 500, true);
        LocalDateTime now = PostVisibility.now();
        AdminAgentRepository.Stats stats = repository.stats(now);
        List<AdminAgentRepository.ReportTypeCount> reportTypes = repository.pendingReportTypes();

        String summary = null;
        try {
            JsonNode output = model.completeFast(QUERY_PROMPT, Map.of(
                    "question", question, "stats", stats, "reportTypes", reportTypes), UNAVAILABLE);
            summary = summary(output, 600);
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        return new QueryResult(summary == null ? fallbackQuery(question, stats, reportTypes) : summary,
                summary == null ? "FALLBACK" : "LLM");
    }

    private static String fallbackQuery(String question, AdminAgentRepository.Stats stats,
            List<AdminAgentRepository.ReportTypeCount> reportTypes) {
        String text = question.toLowerCase(Locale.ROOT);
        if (text.contains("举报")) {
            String breakdown = reportTypes.stream()
                    .map(type -> ("COMMENT".equals(type.targetType()) ? "评论" : "印记") + " " + type.count() + " 条")
                    .collect(Collectors.joining("，"));
            return "当前待处理举报 " + stats.pendingReports() + " 条"
                    + (breakdown.isEmpty() ? "。" : "；" + breakdown + "。");
        }
        if (text.contains("印记") || text.contains("发帖")) {
            return "今日新增印记 " + stats.todayPosts() + " 条。";
        }
        if (text.contains("风物") || text.contains("活跃")) {
            if (stats.activeSpots().isEmpty()) return "近 7 日暂无活跃风物。";
            String spots = stats.activeSpots().stream()
                    .map(spot -> spot.name() + "（" + spot.postCount() + " 条）")
                    .collect(Collectors.joining("，"));
            return "近 7 日活跃风物：" + spots + "。";
        }
        return fallback(stats);
    }

    private static String summary(JsonNode output, int limit) {
        if (output == null || !output.isObject()) return null;
        JsonNode value = output.path("summary");
        if (!value.isTextual()) return null;
        String text = value.textValue().strip();
        if (text.isEmpty() || text.codePointCount(0, text.length()) > limit) return null;
        return text;
    }

    private static String fallback(AdminAgentRepository.Stats stats) {
        String active = stats.activeSpots().isEmpty()
                ? "近 7 日暂无活跃风物"
                : "近 7 日最活跃的是 " + stats.activeSpots().get(0).name()
                + "（" + stats.activeSpots().get(0).postCount() + " 条）";
        return "今日新增印记 " + stats.todayPosts() + " 条，待处理举报 " + stats.pendingReports()
                + " 条；" + active + "。";
    }

    record Brief(String summary, AdminAgentRepository.Stats stats, String generatedAt, String source) {
    }

    record QueryResult(String summary, String source) {
    }
}
