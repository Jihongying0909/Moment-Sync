package com.momentsync.chat;

import java.util.Map;
import com.momentsync.notification.NotificationChanged;
import com.momentsync.notification.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Commit callbacks only enqueue hints; database reads and network writes run on bounded workers. */
@Component
class ChatSocketPushes {
    private static final Logger log = LoggerFactory.getLogger(ChatSocketPushes.class);
    private final ChatSocketSessions sessions;
    private final ChatMessages messages;
    private final NotificationService notifications;
    private final ThreadPoolTaskExecutor executor;

    ChatSocketPushes(ChatSocketSessions sessions, ChatMessages messages, NotificationService notifications,
            @Qualifier("chatSocketExecutor") ThreadPoolTaskExecutor executor) {
        this.sessions = sessions;
        this.messages = messages;
        this.notifications = notifications;
        this.executor = executor;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void message(ChatMessageCommitted event) {
        enqueue(() -> {
            for (long user : messages.deliveryRecipients(event.conversationId())) {
                sessions.push(user, () -> messages.delivery(user, event.conversationId(), event.messageId())
                        .map(message -> ChatSocketFrame.success("MESSAGE", null, message)).orElse(null));
                chatCount(user);
            }
        });
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void read(ChatReadCommitted event) {
        enqueue(() -> chatCount(event.userId()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void conversations(ChatConversationsChanged event) {
        enqueue(() -> {
            for (long user : event.userIds()) {
                sessions.push(user, () -> ChatSocketFrame.success("CONVERSATIONS_CHANGED", null, null));
                chatCount(user);
            }
        });
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void notification(NotificationChanged event) {
        enqueue(() -> notificationCount(event.userId()));
    }

    void initialCounts(ChatSocketSessions.Connection connection, long user) {
        enqueue(() -> {
            sessions.sendAuthenticated(connection, () -> chatCountFrame(user));
            sessions.sendAuthenticated(connection, () -> notificationCountFrame(user));
        });
    }

    private void chatCount(long user) {
        sessions.push(user, () -> chatCountFrame(user));
    }

    private void notificationCount(long user) {
        sessions.push(user, () -> notificationCountFrame(user));
    }

    private ChatSocketFrame chatCountFrame(long user) {
        return ChatSocketFrame.success("CHAT_UNREAD_COUNT", null, Map.of("count", messages.unreadCount(user)));
    }

    private ChatSocketFrame notificationCountFrame(long user) {
        return ChatSocketFrame.success("NOTIFICATION_UNREAD_COUNT", null, Map.of("count", notifications.unreadCount(user)));
    }

    private void enqueue(Runnable task) {
        try {
            executor.execute(() -> {
                try {
                    task.run();
                } catch (RuntimeException exception) {
                    log.warn("Chat real-time hint unavailable; refresh to recover");
                }
            });
        } catch (TaskRejectedException exception) {
            log.warn("Chat real-time queue full; refresh to recover");
        }
    }
}
