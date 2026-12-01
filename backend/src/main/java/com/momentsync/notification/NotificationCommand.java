package com.momentsync.notification;

/** targetType/targetId must both be absent, or a supported reference and positive ID. */
public record NotificationCommand(long userId, Long actorId, NotificationType type,
                                  String targetType, Long targetId, String content) {}
