package com.momentsync.circle;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;

record CircleInput(String name, String description, String category, String coverUrl) {
    static CircleInput from(JsonNode body) {
        if (!body.isObject()) {
            throw ApiException.invalid("请求体须为 JSON 对象");
        }
        String name = field(body, "name", 30);
        if (name.isEmpty()) {
            throw ApiException.invalid("圈子名称不能为空");
        }
        return new CircleInput(name, field(body, "description", 300), field(body, "category", 20),
                optionalField(body, "coverUrl", 500));
    }

    private static String field(JsonNode body, String name, int limit) {
        JsonNode value = body.get(name);
        if (value == null) {
            return "";
        }
        if (!value.isTextual()) {
            throw ApiException.invalid(name + " 须为字符串");
        }
        return CommunityQuery.limited(value.textValue(), name, limit);
    }

    private static String optionalField(JsonNode body, String name, int limit) {
        JsonNode value = body.get(name);
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isTextual()) {
            throw ApiException.invalid(name + " 须为字符串");
        }
        String text = CommunityQuery.limited(value.textValue(), name, limit);
        return text.isEmpty() ? null : text;
    }
}
