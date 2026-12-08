package com.momentsync.admin;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.agent.AgentModelGateway;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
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
}
