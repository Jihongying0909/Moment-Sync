package com.momentsync.notification;

public enum NotificationCategory {
    INTERACTION, COMMENT, RELATION, SYSTEM, CAPSULE;

    boolean includes(NotificationType type) {
        if (this == CAPSULE) return type == NotificationType.CAPSULE_UNLOCKED;
        return this == type.category();
    }
}
