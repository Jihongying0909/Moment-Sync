package com.momentsync.moderation;

import java.util.Set;

import com.momentsync.web.PageRequest;
import com.momentsync.web.RequestValues;

record ReportFilter(String status, String targetType, PageRequest page) {
    static ReportFilter from(String status, String type, int page, int size) {
        if (status != null) RequestValues.choice(status, "举报状态", Set.of("PENDING", "RESOLVED", "REJECTED"));
        if (type != null) ReportTarget.parse(type);
        return new ReportFilter(status, type, new PageRequest(page, size));
    }
}
