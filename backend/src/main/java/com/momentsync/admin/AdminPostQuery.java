package com.momentsync.admin;

import java.time.LocalDate;
import java.util.Set;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.RequestValues;

record AdminPostQuery(String visibility, String status, String keyword, Long authorId, Long circleId, String mediaType,
                      LocalDate createdFrom, LocalDate createdTo, PageRequest page) {
    AdminPostQuery {
        visibility = filter(visibility, "可见性", Set.of("PUBLIC", "CONNECTIONS", "PRIVATE"));
        status = filter(status, "印记状态", Set.of("PUBLISHED", "OFFLINE"));
        mediaType = filter(mediaType, "媒体类型", Set.of("TEXT", "IMAGE", "VIDEO"));
        keyword = RequestValues.limited(keyword, "关键词", 100);
        if (authorId != null) RequestValues.positiveId(authorId);
        if (circleId != null) RequestValues.positiveId(circleId);
        if (createdFrom != null && createdTo != null && createdFrom.isAfter(createdTo)) {
            throw ApiException.invalid("开始日期不能晚于结束日期");
        }
    }

    private static String filter(String value, String label, Set<String> allowed) {
        String cleaned = RequestValues.optional(value);
        return cleaned == null ? null : RequestValues.choice(cleaned, label, allowed);
    }
}
