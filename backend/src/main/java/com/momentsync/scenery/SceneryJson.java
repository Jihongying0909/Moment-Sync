package com.momentsync.scenery;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

public final class SceneryJson {
    private static final ObjectMapper JSON = new ObjectMapper();

    private SceneryJson() {
    }

    public static List<Integer> months(String raw) {
        JsonNode array = array(raw);
        var values = new ArrayList<Integer>(array.size());
        for (JsonNode item : array) {
            if (!item.isInt()) throw invalid(raw);
            values.add(item.intValue());
        }
        return List.copyOf(values);
    }

    public static List<String> quotes(String raw) {
        JsonNode array = array(raw);
        var values = new ArrayList<String>(array.size());
        for (JsonNode item : array) {
            if (!item.isTextual()) throw invalid(raw);
            values.add(item.textValue());
        }
        return List.copyOf(values);
    }

    private static JsonNode array(String raw) {
        if (raw == null || raw.isBlank()) return JSON.createArrayNode();
        try {
            JsonNode value = JSON.readTree(unquote(raw));
            if (!value.isArray()) throw invalid(raw);
            return value;
        } catch (JsonProcessingException error) {
            throw invalid(raw);
        }
    }

    private static String unquote(String raw) throws JsonProcessingException {
        String text = raw.trim();
        if (text.length() >= 2 && text.charAt(0) == '"' && text.charAt(text.length() - 1) == '"') {
            return JSON.readValue(text, String.class);
        }
        return text;
    }

    private static IllegalStateException invalid(String raw) {
        return new IllegalStateException("风物 JSON 数据格式错误: " + raw);
    }
}
