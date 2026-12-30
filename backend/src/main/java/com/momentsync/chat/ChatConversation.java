package com.momentsync.chat;

import java.time.LocalDateTime;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.momentsync.web.AuthorResponse;

public record ChatConversation(String id, String type, String name, String ownerId, String avatarUrl,
        AuthorResponse peer, boolean readOnly, long unreadCount, ChatMessage lastMessage,
        @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime lastMessageAt,
        boolean friend, int strangerQuotaRemaining) {
    public ChatConversation(String id, String type, String name, String ownerId, String avatarUrl,
            AuthorResponse peer, boolean readOnly, long unreadCount, ChatMessage lastMessage,
            LocalDateTime lastMessageAt) {
        this(id, type, name, ownerId, avatarUrl, peer, readOnly, unreadCount, lastMessage, lastMessageAt, !readOnly, readOnly ? 0 : -1);
    }
}
