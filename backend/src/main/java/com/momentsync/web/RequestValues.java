package com.momentsync.web;

import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;

public final class RequestValues {
    private RequestValues() {}

    public static long positiveId(long id) {
        if (id <= 0) throw ApiException.invalid("ID 须为正整数");
        return id;
    }

    public static long stringId(JsonNode value) {
        if (!value.isTextual() || !value.textValue().matches("[0-9]+")) {
            throw ApiException.invalid("ID 须为正整数字符串");
        }
        try {
            return positiveId(Long.parseLong(value.textValue()));
        } catch (NumberFormatException exception) {
            throw ApiException.invalid("ID 超出范围");
        }
    }

    public static String text(JsonNode body, String field, int limit, boolean required) {
        if (!body.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
        var value = body.path(field);
        if (value.isMissingNode() && !required) return "";
        if (!value.isTextual()) throw ApiException.invalid(field + " 须为字符串");
        String cleaned = limited(value.textValue(), field, limit);
        if (required && cleaned.isEmpty()) throw ApiException.invalid(field + " 不能为空");
        return cleaned;
    }

    public static String limited(String value, String field, int limit) {
        String cleaned = value.strip();
        if (cleaned.codePointCount(0, cleaned.length()) > limit) {
            throw ApiException.invalid(field + " 最多 " + limit + " 个字符");
        }
        return cleaned;
    }

    public static String optional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public static String choice(String value, String field, Set<String> allowed) {
        if (value == null || !allowed.contains(value)) throw ApiException.invalid(field + " 无效");
        return value;
    }

    public static String contains(String value) {
        return "%" + value.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }
}
