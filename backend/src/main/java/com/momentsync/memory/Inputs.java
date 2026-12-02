package com.momentsync.memory;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

public final class Inputs {
    private Inputs() {}

    public static JsonNode object(JsonNode n) {
        if (n == null || !n.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
        return n;
    }

    public static String text(JsonNode n, String key, int max, boolean required) {
        JsonNode v = n.get(key);
        if (v == null || v.isNull()) {
            if (required) throw ApiException.invalid(key + " 不能为空");
            return null;
        }
        if (!v.isTextual()) throw ApiException.invalid(key + " 须为字符串");
        String s = v.asText().strip();
        if (s.length() > max || (required && s.replaceAll("[\\p{Z}\\s\\p{Cf}]+", "").isEmpty()))
            throw ApiException.invalid(key + " 长度不合法");
        return s.isEmpty() ? null : s;
    }

    public static long id(String s) {
        try {
            if (s == null || !s.matches("[1-9][0-9]{0,18}")) throw new NumberFormatException();
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            throw ApiException.invalid("ID 须为正整数的字符串");
        }
    }

    public static Long id(JsonNode n, String key) {
        String s = text(n, key, 19, false);
        return s == null ? null : id(s);
    }

    public static List<Long> ids(JsonNode n, String key, int limit) {
        JsonNode a = n.get(key);
        if (a == null || a.isNull()) return List.of();
        if (!a.isArray() || a.size() > limit) throw ApiException.invalid(key + " 数量不合法");
        var ids = new LinkedHashSet<Long>();
        for (JsonNode v : a) {
            if (!v.isTextual()) throw ApiException.invalid(key + " ID 须为字符串");
            ids.add(id(v.asText()));
        }
        return List.copyOf(ids);
    }

    public static String visibility(JsonNode n) {
        String s = text(n, "visibility", 20, false);
        if (s == null) return "PUBLIC";
        if (!Set.of("PUBLIC", "CONNECTIONS", "PRIVATE").contains(s))
            throw ApiException.invalid("未知可见范围");
        return s;
    }

    public static LocalDate date(String s) {
        try {
            LocalDate d = LocalDate.parse(s);
            if (d.getYear() < 1000 || d.getYear() > 9999) throw new DateTimeException("year");
            return d;
        } catch (DateTimeException e) {
            throw ApiException.invalid("日期须为有效的 yyyy-MM-dd");
        }
    }

    public static LocalDateTime time(String s) {
        try {
            String value = s.replace('T', ' ');
            if (!value.matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}(:\\d{2})?"))
                throw new DateTimeException("format");
            return date(value.substring(0, 10)).atTime(LocalTime.parse(value.substring(11)));
        } catch (DateTimeException e) {
            throw ApiException.invalid("时间格式无效");
        }
    }

    public static int integer(JsonNode n, String key, int fallback, int max) {
        JsonNode v = n.get(key);
        if (v == null || v.isNull()) return fallback;
        if (!v.isIntegralNumber() || !v.canConvertToInt() || v.intValue() < 0 || v.intValue() > max)
            throw ApiException.invalid(key + " 须为有效整数");
        return v.intValue();
    }

    public static String format(LocalDateTime t) {
        return t == null ? null : t.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
    }

    public static ApiException missing() {
        return new ApiException(404, 40401, "内容不存在或已不可见");
    }
}
