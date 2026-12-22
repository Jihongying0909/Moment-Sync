package com.momentsync.chat;

import java.util.ArrayList;
import java.util.List;
import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;

final class ChatInput {
    private ChatInput() {}

    static SendChatMessage message(JsonNode body, String frameKey) {
        String clientId = text(body, "clientMessageId", false);
        if (clientId != null && !clientId.matches("[a-zA-Z0-9_-]{1,64}")) {
            throw ApiException.invalid("clientMessageId 须为 1–64 位字母、数字、下划线或短横线");
        }
        String postId = text(body, "refPostId", false);
        return new SendChatMessage(text(body, "messageType", true), text(body, "content", false),
                postId == null ? null : id(postId), clientId == null ? frameKey : "client:" + clientId);
    }

    static void object(JsonNode body) {
        if (body == null || !body.isObject()) throw ApiException.invalid("请求体必须为 JSON 对象");
    }

    static String text(JsonNode body, String field, boolean required) {
        object(body);
        JsonNode value = body.get(field);
        if (!required && (value == null || value.isNull())) return null;
        if (value == null || !value.isTextual()) throw ApiException.invalid(field + " 必须为字符串");
        return value.textValue();
    }

    static long id(String value) {
        if (value == null || !value.matches("[1-9][0-9]{0,18}")) throw ApiException.invalid("ID 必须为正整数字符串");
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            throw ApiException.invalid("ID 超出 BIGINT 范围");
        }
    }

    static List<Long> ids(JsonNode body, String field) {
        object(body);
        JsonNode values = body.get(field);
        if (values == null || !values.isArray() || values.isEmpty() || values.size() > 49) {
            throw ApiException.invalid(field + " 必须包含 1–49 个用户 ID");
        }
        List<Long> ids = new ArrayList<>();
        for (JsonNode value : values) {
            if (!value.isTextual()) throw ApiException.invalid("用户 ID 必须为字符串");
            ids.add(id(value.textValue()));
        }
        return ids;
    }

    static void positive(long... ids) {
        for (long id : ids) if (id <= 0) throw ApiException.invalid("ID 必须为正整数");
    }

    static String name(String name) {
        if (name == null || name.isBlank() || name.codePointCount(0, name.length()) > 100) {
            throw ApiException.invalid("群名称须为 1–100 个字符");
        }
        return name.strip();
    }

    static List<Long> members(long viewer, List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 49 || ids.stream().anyMatch(id -> id == null || id <= 0 || id == viewer)
                || ids.stream().distinct().count() != ids.size()) {
            throw ApiException.invalid("请选择 1–49 位不同的其他用户");
        }
        return List.copyOf(ids);
    }
}
