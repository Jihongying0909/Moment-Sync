package com.momentsync.user;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;

record ProfileRequest(String nickname, String avatarUrl, String bio, List<Long> tagIds) {
    static ProfileRequest from(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw ApiException.invalid("请求体必须为 JSON 对象");
        }
        String nickname = text(body, "nickname", 50);
        if (nickname == null || nickname.isBlank()) {
            throw ApiException.invalid("nickname 不能为空");
        }
        String avatar = text(body, "avatarUrl", 500);
        if (avatar != null) {
            validateAvatar(avatar);
        }
        return new ProfileRequest(nickname, avatar, text(body, "bio", 300), tagIds(body.get("tagIds")));
    }

    private static String text(JsonNode body, String field, int limit) {
        JsonNode node = body.get(field);
        if (node == null || node.isNull()) {
            return null;
        }
        if (!node.isTextual()) {
            throw ApiException.invalid(field + " 必须为字符串");
        }
        String value = node.textValue().strip();
        if (value.codePointCount(0, value.length()) > limit) {
            throw ApiException.invalid(field + " 最多 " + limit + " 个字符");
        }
        return value.isEmpty() ? null : value;
    }

    private static void validateAvatar(String value) {
        try {
            URI uri = new URI(value);
            boolean sitePath = value.startsWith("/") && !value.startsWith("//") && uri.getHost() == null;
            boolean webUrl = ("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    && uri.getHost() != null && uri.getUserInfo() == null;
            if (sitePath || webUrl) {
                return;
            }
        } catch (URISyntaxException ignored) {
            // Invalid syntax and unsupported protocols use the same validation response.
        }
        throw ApiException.invalid("avatarUrl 必须为 HTTP(S) 地址或站内路径");
    }

    private static List<Long> tagIds(JsonNode node) {
        if (node == null || node.isNull()) {
            return List.of();
        }
        if (!node.isArray() || node.size() > 5) {
            throw ApiException.invalid("tagIds 必须为最多 5 项的字符串数组");
        }
        List<Long> ids = new ArrayList<>();
        for (JsonNode item : node) {
            if (!item.isTextual() || !item.textValue().matches("[1-9][0-9]{0,18}")) {
                throw ApiException.invalid("标签 ID 必须为正整数的字符串");
            }
            try {
                ids.add(Long.parseLong(item.textValue()));
            } catch (NumberFormatException exception) {
                throw ApiException.invalid("标签 ID 超出 BIGINT 范围");
            }
        }
        return ids.stream().distinct().toList();
    }
}
