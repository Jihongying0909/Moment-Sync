package com.momentsync.moderation;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

record ReportRow(String id,
                 @JsonInclude(JsonInclude.Include.NON_NULL) String reporterId,
                 @JsonInclude(JsonInclude.Include.NON_NULL) String reporterNickname,
                 String targetType, String targetId, String circleId, String targetTitle, String targetContent,
                 List<String> imageUrls, String reason, String status, String handlerId, String note,
                 String handledAt, String createdAt) {
    ReportRow withImageUrls(List<String> imageUrls) {
        return new ReportRow(id, reporterId, reporterNickname, targetType, targetId, circleId, targetTitle,
                targetContent, imageUrls, reason, status, handlerId, note, handledAt, createdAt);
    }
}
