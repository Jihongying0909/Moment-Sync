package com.momentsync.circle;

import com.momentsync.web.ApiException;

final class CommunityQuery {
    private CommunityQuery() {}

    static String limited(String value, String name, int limit) {
        String stripped = value.strip();
        if (stripped.codePointCount(0, stripped.length()) > limit) {
            throw ApiException.invalid(name + " 最多 " + limit + " 个字符");
        }
        return stripped;
    }

    static String containsPattern(String keyword) {
        return "%" + limited(keyword, "keyword", 100)
                .replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }

    static long positiveId(long id) {
        if (id <= 0) {
            throw ApiException.invalid("ID 须为正整数");
        }
        return id;
    }
}
