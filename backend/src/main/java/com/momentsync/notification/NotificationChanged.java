package com.momentsync.notification;

/** Published in the writing transaction. Consumers delivering pushes must use AFTER_COMMIT. */
public record NotificationChanged(long userId) {}
