package com.momentsync.chat;

import java.time.LocalDateTime;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.momentsync.web.AuthorResponse;

public record ChatConversation(String id, String type, String name, String ownerId, String avatarUrl,
        AuthorResponse peer, boolean readOnly, long unreadCount, ChatMessage lastMessage,
        @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime lastMessageAt) {}
