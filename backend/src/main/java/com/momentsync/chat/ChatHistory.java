package com.momentsync.chat;

import java.util.List;

/** Newest first; use nextBeforeId only when hasMore is true. */
public record ChatHistory(List<ChatMessage> items, boolean hasMore, String nextBeforeId) {}
