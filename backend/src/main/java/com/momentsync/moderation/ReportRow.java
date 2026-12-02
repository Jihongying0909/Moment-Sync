package com.momentsync.moderation;

import com.fasterxml.jackson.annotation.JsonInclude;

record ReportRow(String id,
                 @JsonInclude(JsonInclude.Include.NON_NULL) String reporterId,
                 @JsonInclude(JsonInclude.Include.NON_NULL) String reporterNickname,
                 String targetType, String targetId, String circleId, String targetTitle, String targetContent,
                 String reason, String status, String handlerId, String note, String handledAt, String createdAt) {}
