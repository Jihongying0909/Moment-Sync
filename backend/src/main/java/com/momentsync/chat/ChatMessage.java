package com.momentsync.chat;

import java.time.LocalDateTime;
import com.fasterxml.jackson.annotation.JsonFormat;

public record ChatMessage(String id, String conversationId, String senderId, String messageType,
        String content, String refPostId, PostCardPreview postCard, boolean cardAvailable,
        @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss") LocalDateTime createdAt) {}
