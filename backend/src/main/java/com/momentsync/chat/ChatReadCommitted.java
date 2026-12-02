package com.momentsync.chat;

/** Published inside the transaction; consume AFTER_COMMIT. */
public record ChatReadCommitted(long userId) {}
