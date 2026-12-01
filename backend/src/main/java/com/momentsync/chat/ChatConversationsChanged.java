package com.momentsync.chat;

import java.util.List;

/** Includes removed members so clients can invalidate stale conversation lists after commit. */
public record ChatConversationsChanged(List<Long> userIds) {
    public ChatConversationsChanged {
        userIds = List.copyOf(userIds);
    }
}
