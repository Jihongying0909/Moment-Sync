package com.momentsync.admin;

import java.util.Locale;
import java.util.Map;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.agent.AgentModelGateway;
import com.momentsync.web.ApiException;
import org.springframework.stereotype.Service;

@Service
class AdminReportAiService {
    private static final String UNAVAILABLE = "举报建议暂不可用";
    private static final Set<String> RISKS = Set.of("LOW", "MEDIUM", "HIGH");
    private static final Set<String> ACTIONS = Set.of("OFFLINE", "DELETE_COMMENT", "REJECT", "NONE");
    private static final String[] HIGH_WORDS = {
            "违法", "色情", "暴力", "隐私", "泄露", "诈骗", "恐吓", "毒品", "枪支", "仇恨", "自杀", "未成年"};
    private static final String[] MEDIUM_WORDS = {
            "广告", "辱骂", "引战", "攻击", "刷屏", "代课", "代考", "发票", "办证", "垃圾"};
    private static final String PROMPT = """
            你是校园管理后台的举报审核助手。只输出一个 JSON 对象，不使用 Markdown。
            根据举报原因和被举报内容判断风险，建议只读，不能自动处置。
            riskLevel 取 LOW、MEDIUM 或 HIGH。
            recommendedAction 取 OFFLINE、DELETE_COMMENT、REJECT 或 NONE，动作要和 targetType 匹配。
            只输出：{"riskLevel":"MEDIUM","suggestion":"...","recommendedAction":"OFFLINE"}
            """;

    private final AdminReportAiRepository reports;
    private final AgentModelGateway model;

    AdminReportAiService(AdminReportAiRepository reports, AgentModelGateway model) {
        this.reports = reports;
        this.model = model;
    }

    Suggestion suggest(long reportId) {
        AdminReportAiRepository.ReportContext report = reports.find(reportId)
                .orElseThrow(() -> new ApiException(404, 40401, "举报不存在"));
        try {
            JsonNode output = model.completeFast(PROMPT, Map.of(
                    "targetType", report.targetType(), "status", report.status(), "reason", report.reason(),
                    "targetTitle", nullToEmpty(report.targetTitle()),
                    "targetContent", nullToEmpty(report.targetContent())), UNAVAILABLE);
            Suggestion suggestion = read(output, report);
            if (suggestion != null) return suggestion;
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        return fallback(report);
    }

    private static Suggestion read(JsonNode output, AdminReportAiRepository.ReportContext report) {
        if (output == null || !output.isObject()) return null;
        String risk = text(output, "riskLevel", 10);
        String suggestion = text(output, "suggestion", 300);
        String action = text(output, "recommendedAction", 20);
        if (risk == null || suggestion == null || action == null) return null;
        if (!RISKS.contains(risk) || !ACTIONS.contains(action)) return null;
        if ("DELETE_COMMENT".equals(action) && !"COMMENT".equals(report.targetType())) return null;
        if ("OFFLINE".equals(action) && !"POST".equals(report.targetType())) return null;
        return new Suggestion(risk, suggestion, action, "LLM");
    }

    private static String text(JsonNode output, String field, int limit) {
        JsonNode value = output.path(field);
        if (!value.isTextual()) return null;
        String text = value.textValue().strip();
        return text.isEmpty() || text.codePointCount(0, text.length()) > limit ? null : text;
    }

    private static Suggestion fallback(AdminReportAiRepository.ReportContext report) {
        String text = (nullToEmpty(report.reason()) + " " + nullToEmpty(report.targetTitle()) + " "
                + nullToEmpty(report.targetContent())).toLowerCase(Locale.ROOT);
        boolean high = containsAny(text, HIGH_WORDS);
        boolean medium = containsAny(text, MEDIUM_WORDS);
        String risk = high ? "HIGH" : (medium ? "MEDIUM" : "LOW");
        if (!high && !medium) {
            return new Suggestion("LOW", "信息不足，建议人工复核举报内容。", "NONE", "FALLBACK");
        }
        boolean comment = "COMMENT".equals(report.targetType());
        String action = comment ? "DELETE_COMMENT" : "OFFLINE";
        String suggestion = "举报内容命中" + (high ? "高风险" : "中风险") + "关键词，建议"
                + (comment ? "删除评论" : "下架印记") + "并保留举报记录。";
        return new Suggestion(risk, suggestion, action, "FALLBACK");
    }

    private static boolean containsAny(String text, String[] words) {
        for (String word : words) {
            if (text.contains(word)) return true;
        }
        return false;
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    record Suggestion(String riskLevel, String suggestion, String recommendedAction, String source) {
    }
}
