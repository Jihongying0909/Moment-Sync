package com.momentsync.chat;

/** Published inside the transaction. Consumers must use AFTER_COMMIT and resolve each recipient afresh. */
public record ChatMessageCommitted(long conversationId, long messageId) {}
