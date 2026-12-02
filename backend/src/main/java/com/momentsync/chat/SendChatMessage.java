package com.momentsync.chat;

/** content is text or an existing uploaded image reference. POST_CARD stores only refPostId. */
public record SendChatMessage(String messageType, String content, Long refPostId) {}
