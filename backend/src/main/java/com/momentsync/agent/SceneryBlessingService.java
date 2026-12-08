package com.momentsync.agent;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import org.springframework.stereotype.Service;

@Service
class SceneryBlessingService {
    private static final String UNAVAILABLE = "校园风物助手暂不可用";
    private static final String PROMPT = """
            你是校园明信片寄语助手。只输出一个 JSON 对象，不使用 Markdown。
            根据点位信息和用户草稿写 3 条温暖、简短的中文寄语，每条不超过 120 字。
            格式：{"suggestions":["...","...","..."]}
            """;

    private final SceneryAgentRepository spots;
    private final AgentModelGateway model;

    SceneryBlessingService(SceneryAgentRepository spots, AgentModelGateway model) {
        this.spots = spots;
        this.model = model;
    }

    BlessingResult blessing(JsonNode body) {
        BlessingInput input = BlessingInput.from(body);
        SceneryAgentRepository.Spot spot = spots.find(input.spotId())
                .orElseThrow(() -> new ApiException(404, 40401, "风物点位不存在"));
        List<String> local = spot.fallbackQuotes();
        try {
            JsonNode output = model.completeFast(PROMPT, Map.of(
                    "spot", Map.of("name", spot.name(), "description", spot.description(),
                            "photoTip", spot.photoTip()),
                    "draftText", input.draftText()), UNAVAILABLE);
            List<String> suggestions = suggestions(output);
            if (suggestions.size() == 3) return new BlessingResult(suggestions, "LLM");
            List<String> merged = new ArrayList<>(suggestions);
            for (String quote : local) {
                if (merged.size() == 3) break;
                if (!merged.contains(quote)) merged.add(quote);
            }
            return new BlessingResult(List.copyOf(merged), "FALLBACK");
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        return new BlessingResult(local.stream().limit(3).toList(), "FALLBACK");
    }

    private static List<String> suggestions(JsonNode output) {
        if (output == null || !output.isObject()) return List.of();
        JsonNode values = output.path("suggestions");
        if (!values.isArray()) return List.of();
        List<String> suggestions = new ArrayList<>(3);
        for (JsonNode value : values) {
            if (!value.isTextual()) continue;
            String text = value.textValue().strip();
            if (text.isEmpty() || text.codePointCount(0, text.length()) > 120 || suggestions.contains(text)) continue;
            suggestions.add(text);
            if (suggestions.size() == 3) break;
        }
        return List.copyOf(suggestions);
    }

    record BlessingInput(long spotId, String draftText) {
        static BlessingInput from(JsonNode body) {
            if (!body.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
            return new BlessingInput(RequestValues.stringId(body.path("spotId")),
                    RequestValues.text(body, "draftText", 120, false));
        }
    }

    record BlessingResult(List<String> suggestions, String source) {
    }
}
