package com.momentsync.notification;

import com.momentsync.web.AuthorResponse;

public record NotificationResponse(String id, NotificationType type, NotificationCategory category,
                                   AuthorResponse actor, String targetType, String targetId,
                                   String content, boolean isRead, String createdAt) {}
