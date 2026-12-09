package com.momentsync.scenery;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;

record AdminScenerySpot(String id, String code, String name, String campus, String category,
                        List<Integer> bloomMonths, BigDecimal mapX, BigDecimal mapY,
                        String locationHint, String stampLabel, String coverUrl, String description,
                        String photoTip, List<String> fallbackQuotes, boolean featured, int sortOrder) {
    static final Set<String> CAMPUSES = Set.of("YUEHAI", "LIHU");
    static final Set<String> CATEGORIES = Set.of("FLORA", "ARCHITECTURE", "LIFESTYLE");
    private static final List<Integer> ALL_YEAR = IntStream.rangeClosed(1, 12).boxed().toList();

    static AdminScenerySpot from(JsonNode body, AdminScenerySpot old) {
        String name = RequestValues.text(body, "name", 64, true);
        String campus = RequestValues.choice(RequestValues.text(body, "campus", 16, true), "校区", CAMPUSES);
        String category = RequestValues.choice(RequestValues.text(body, "category", 24, true), "分类", CATEGORIES);
        if (body.has("status")) validateStatus(body.get("status").textValue());
        String cover = text(body, "coverUrl", 255, false, old == null ? "" : old.coverUrl());
        if (!cover.isEmpty() && !cover.matches("/uploads/scenery/[A-Za-z0-9_-]+\\.(webp|jpg|jpeg|png)")) {
            throw ApiException.invalid("封面须为 /uploads/scenery/ 下的图片");
        }
        if (body.has("featured") && !body.get("featured").isBoolean()) throw ApiException.invalid("featured 须为布尔值");
        if (body.has("sortOrder") && !body.get("sortOrder").isInt()) throw ApiException.invalid("sortOrder 须为整数");
        return new AdminScenerySpot(old == null ? null : old.id(), code(body, old), name, campus, category,
                months(body.path("bloomMonths")), coordinate(body, "mapX"), coordinate(body, "mapY"),
                text(body, "locationHint", 128, true, old == null ? name : old.locationHint()),
                text(body, "stampLabel", 16, true, old == null ? "风物" : old.stampLabel()), cover,
                text(body, "description", 255, true, old == null ? name : old.description()),
                text(body, "photoTip", 255, false, old == null ? "" : old.photoTip()), quotes(body, old),
                body.path("featured").asBoolean(old != null && old.featured()),
                body.path("sortOrder").asInt(old == null ? 0 : old.sortOrder()));
    }

    static void validateStatus(String status) {
        if (!"ACTIVE".equals(status)) throw ApiException.invalid("当前风物库暂不支持停用点位");
    }

    private static String code(JsonNode body, AdminScenerySpot old) {
        if (!body.has("code")) return old == null ? UUID.randomUUID().toString().replace("-", "") : old.code();
        String code = RequestValues.text(body, "code", 32, true);
        if (!code.matches("[A-Za-z0-9_-]+")) throw ApiException.invalid("点位编码格式无效");
        return code;
    }

    private static String text(JsonNode body, String key, int limit, boolean required, String fallback) {
        return body.has(key) ? RequestValues.text(body, key, limit, required) : fallback;
    }

    private static BigDecimal coordinate(JsonNode body, String key) {
        JsonNode value = body.path(key);
        if (!value.isNumber()) {
            throw ApiException.invalid(key + " 须为数字");
        }
        BigDecimal coordinate = value.decimalValue();
        if (coordinate.signum() < 0 || coordinate.compareTo(BigDecimal.valueOf(100)) > 0
                || coordinate.stripTrailingZeros().scale() > 2) {
            throw ApiException.invalid(key + " 须在 0–100 之间，最多两位小数");
        }
        return coordinate;
    }

    private static List<Integer> months(JsonNode values) {
        if (!values.isArray() || values.size() > 12) throw ApiException.invalid("bloomMonths 须为月份数组");
        if (values.isEmpty()) return ALL_YEAR;
        var months = new ArrayList<Integer>();
        for (JsonNode value : values) {
            if (!value.isInt() || value.intValue() < 1 || value.intValue() > 12 || months.contains(value.intValue())) {
                throw ApiException.invalid("赏期须为不重复的 1–12 月");
            }
            months.add(value.intValue());
        }
        return List.copyOf(months);
    }

    private static List<String> quotes(JsonNode body, AdminScenerySpot old) {
        if (!body.has("fallbackQuotes")) {
            return old == null ? List.of("把今天的校园风景寄给你。", "下次一起去看看吧。", "愿这张明信片带给你好心情。")
                    : old.fallbackQuotes();
        }
        JsonNode quotes = body.get("fallbackQuotes");
        if (!quotes.isArray() || quotes.size() != 3) throw ApiException.invalid("请提供三条备用寄语");
        var result = new ArrayList<String>();
        for (JsonNode quote : quotes) {
            if (!quote.isTextual() || quote.textValue().isBlank()) throw ApiException.invalid("寄语不能为空");
            result.add(RequestValues.limited(quote.textValue(), "寄语", 160));
        }
        return List.copyOf(result);
    }
}
