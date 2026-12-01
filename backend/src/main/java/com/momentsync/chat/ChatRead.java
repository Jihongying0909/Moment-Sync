package com.momentsync.chat;

public record ChatRead(String lastReadMessageId, long unreadCount) {}
