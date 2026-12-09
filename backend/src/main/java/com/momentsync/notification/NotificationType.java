package com.momentsync.notification;

public enum NotificationType {
    FOLLOW(NotificationCategory.RELATION), FRIEND_REQUEST(NotificationCategory.RELATION), FRIEND_ACCEPTED(NotificationCategory.RELATION),
    COMMENT(NotificationCategory.COMMENT), REPLY(NotificationCategory.COMMENT),
    RATING(NotificationCategory.INTERACTION), RESONATE(NotificationCategory.INTERACTION), WARM(NotificationCategory.INTERACTION),
    FUNNY(NotificationCategory.INTERACTION), CHEER(NotificationCategory.INTERACTION), FAVORITE(NotificationCategory.INTERACTION),
    REACTION(NotificationCategory.INTERACTION),
    REPORT_RESOLVED(NotificationCategory.SYSTEM), CAPSULE_UNLOCKED(NotificationCategory.SYSTEM),
    SCENERY_BLOOM(NotificationCategory.SYSTEM);

    private final NotificationCategory category;

    NotificationType(NotificationCategory category) {
        this.category = category;
    }

    public NotificationCategory category() {
        return category;
    }
}
