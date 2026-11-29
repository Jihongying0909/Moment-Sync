package com.momentsync.chat;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ScheduledFuture;
import java.util.function.Supplier;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.web.ApiException;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.websocket.Session;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.adapter.NativeWebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

/** Owns admission, atomic identity binding, bounded writes, and connection cleanup. */
@Component
class ChatSocketSessions {
    private static final Logger log = LoggerFactory.getLogger(ChatSocketSessions.class);
    private static final String BLOCKING_SEND_TIMEOUT = "org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT";
    private final Map<String, Connection> connections = new HashMap<>();
    private final ChatSocketLimits limits;
    private final ChatSocketAuthentication authentication;
    private final ObjectMapper json;
    private final ThreadPoolTaskScheduler scheduler;
    private ScheduledFuture<?> maintenance;

    ChatSocketSessions(ChatSocketLimits limits, ChatSocketAuthentication authentication, ObjectMapper json,
            @Qualifier("chatSocketScheduler") ThreadPoolTaskScheduler scheduler) {
        this.limits = limits;
        this.authentication = authentication;
        this.json = json;
        this.scheduler = scheduler;
    }

    @PostConstruct
    void start() {
        maintenance = scheduler.scheduleWithFixedDelay(this::maintain, Duration.ofMillis(limits.maintenanceIntervalMs()));
    }

    boolean register(WebSocketSession session) {
        session.setTextMessageSizeLimit(limits.maxPayloadBytes());
        session.setBinaryMessageSizeLimit(limits.maxPayloadBytes());
        // The decorator checks elapsed time on contention; Tomcat must also bound a lone blocking write.
        if (session instanceof NativeWebSocketSession nativeSession) {
            Session transport = nativeSession.getNativeSession(Session.class);
            if (transport != null) {
                transport.getUserProperties().put(BLOCKING_SEND_TIMEOUT, (long) limits.sendTimeoutMs());
            }
        }
        synchronized (connections) {
            if (connections.size() < limits.maxConnections()) {
                connections.put(session.getId(), new Connection(session, limits));
                return true;
            }
        }
        closeSession(session, CloseStatus.POLICY_VIOLATION);
        return false;
    }

    Connection find(WebSocketSession session) {
        synchronized (connections) {
            return connections.get(session.getId());
        }
    }

    void bind(Connection connection, ChatSocketAuthentication.Identity identity) {
        synchronized (connections) {
            if (connections.get(connection.session.getId()) != connection || connection.identity != null) {
                throw ApiException.invalid("连接已认证或已关闭");
            }
            if (!Instant.now().isBefore(connection.authDeadline)) {
                throw new ApiException(401, 40101, "登录已失效，请重新登录");
            }
            long count = connections.values().stream().filter(item -> item.identity != null
                    && item.identity.userId() == identity.userId()).count();
            if (count >= limits.maxSessionsPerUser()) {
                throw new ApiException(429, 42901, "连接数量已达上限，请关闭其他连接后重试");
            }
            connection.identity = identity;
        }
    }

    long requireUser(Connection connection) {
        var identity = connection.identity;
        if (identity == null) throw new ApiException(401, 40101, "请先登录");
        return authentication.authenticate(identity.token()).userId();
    }

    void sendAuthenticated(Connection connection, Supplier<ChatSocketFrame> frame) {
        try {
            requireUser(connection);
            ChatSocketFrame result = frame.get();
            if (result != null) send(connection, result);
        } catch (ApiException exception) {
            if (exception.status() == 401 || exception.code() == 40302) {
                reject(connection, null, exception);
            } else {
                log.warn("Chat push authorization unavailable");
            }
        } catch (RuntimeException exception) {
            log.warn("Chat push unavailable");
        }
    }

    void push(long userId, Supplier<ChatSocketFrame> frame) {
        for (Connection connection : snapshot()) {
            var identity = connection.identity;
            if (identity != null && identity.userId() == userId) sendAuthenticated(connection, frame);
        }
    }

    void send(Connection connection, ChatSocketFrame frame) {
        try {
            if (connection.session.isOpen()) connection.session.sendMessage(new TextMessage(json.writeValueAsString(frame)));
        } catch (IOException | RuntimeException exception) {
            close(connection, CloseStatus.SESSION_NOT_RELIABLE);
            log.debug("Chat connection send failed");
        }
    }

    void reject(Connection connection, String requestId, ApiException exception) {
        send(connection, ChatSocketFrame.error(requestId, exception.code(), exception.getMessage()));
        close(connection, CloseStatus.POLICY_VIOLATION);
    }

    void remove(WebSocketSession session) {
        synchronized (connections) {
            connections.remove(session.getId());
        }
    }

    void close(Connection connection, CloseStatus status) {
        remove(connection.session);
        closeSession(connection.session, status);
    }

    private List<Connection> snapshot() {
        synchronized (connections) {
            return List.copyOf(connections.values());
        }
    }

    private void maintain() {
        Instant now = Instant.now();
        for (Connection connection : snapshot()) {
            var identity = connection.identity;
            if (!connection.session.isOpen()) {
                remove(connection.session);
            } else if (identity == null && !now.isBefore(connection.authDeadline)
                    || identity != null && !now.isBefore(identity.expiresAt())) {
                reject(connection, null, new ApiException(401, 40101, "登录已失效，请重新登录"));
            }
        }
    }

    private static void closeSession(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (IOException | RuntimeException exception) {
            log.debug("Chat connection close failed");
        }
    }

    @PreDestroy
    void destroy() {
        if (maintenance != null) maintenance.cancel(false);
        for (Connection connection : snapshot()) close(connection, CloseStatus.GOING_AWAY);
    }

    static final class Connection {
        private final WebSocketSession session;
        private final Instant authDeadline;
        private volatile ChatSocketAuthentication.Identity identity;

        Connection(WebSocketSession session, ChatSocketLimits limits) {
            this.session = new ConcurrentWebSocketSessionDecorator(session, limits.sendTimeoutMs(), limits.sendBufferBytes());
            this.authDeadline = Instant.now().plusMillis(limits.authTimeoutMs());
        }

        boolean authenticated() {
            return identity != null;
        }
    }
}
