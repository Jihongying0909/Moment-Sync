package com.momentsync.chat;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import com.momentsync.web.ApiException;
import com.momentsync.web.StrictJsonBody;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
class ChatSocketHandler extends TextWebSocketHandler {
    private static final Logger log = LoggerFactory.getLogger(ChatSocketHandler.class);
    private final ChatSocketSessions sessions;
    private final ChatSocketAuthentication authentication;
    private final ChatSocketPushes pushes;
    private final ChatMessages messages;
    private final ChatSocketLimits limits;
    private final ObjectReader frameReader;

    ChatSocketHandler(ChatSocketSessions sessions, ChatSocketAuthentication authentication, ChatSocketPushes pushes,
            ChatMessages messages, ChatSocketLimits limits, ObjectMapper json) {
        this.sessions = sessions;
        this.authentication = authentication;
        this.pushes = pushes;
        this.messages = messages;
        this.limits = limits;
        this.frameReader = StrictJsonBody.reader(json);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        sessions.register(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        var connection = sessions.find(session);
        if (connection == null) return;
        String requestId = null;
        try {
            if (message.getPayload().getBytes(StandardCharsets.UTF_8).length > limits.maxPayloadBytes()) {
                sessions.close(connection, CloseStatus.TOO_BIG_TO_PROCESS);
                return;
            }
            JsonNode body = frameReader.readTree(message.getPayload());
            ChatInput.object(body);
            requestId = ChatInput.text(body, "requestId", false);
            if (requestId != null && (requestId.isBlank() || requestId.length() > 64)) {
                requestId = null;
                throw ApiException.invalid("requestId 须为 1–64 个字符");
            }
            String type = ChatInput.text(body, "type", true);
            if (!connection.authenticated()) {
                if (!"AUTH".equals(type)) throw new ApiException(401, 40101, "请先登录");
                authenticate(connection, body, requestId);
                return;
            }
            long user = sessions.requireUser(connection);
            if ("AUTH".equals(type)) {
                sessions.reject(connection, requestId, ApiException.invalid("连接已认证，请重新建立连接"));
                return;
            }
            ChatSocketFrame response = command(user, type, body, requestId, session.getId());
            sessions.sendAuthenticated(connection, () -> response);
        } catch (JsonProcessingException exception) {
            error(connection, requestId, ApiException.invalid("消息须为有效的 JSON 对象"));
        } catch (ApiException exception) {
            error(connection, requestId, exception);
        } catch (RuntimeException exception) {
            log.warn("Chat command failed");
            String failedRequestId = requestId;
            if (connection.authenticated()) {
                sessions.sendAuthenticated(connection, () -> ChatSocketFrame.error(failedRequestId, 50001, "服务暂时不可用，请稍后重试"));
            } else {
                sessions.reject(connection, requestId, new ApiException(500, 50001, "服务暂时不可用，请稍后重试"));
            }
        }
    }

    private void authenticate(ChatSocketSessions.Connection connection, JsonNode body, String requestId) {
        var identity = authentication.authenticate(ChatInput.text(body, "token", true));
        sessions.bind(connection, identity);
        sessions.sendAuthenticated(connection, () -> ChatSocketFrame.success("AUTH_OK", requestId,
                Map.of("userId", Long.toString(identity.userId()), "expiresAt", identity.expiresAt())));
        pushes.initialCounts(connection, identity.userId());
    }

    private ChatSocketFrame command(long user, String type, JsonNode body, String requestId, String sessionId) {
        return switch (type) {
            case "SEND" -> {
                // Legacy clients restart their counters on launch. Scope requestId to this socket.
                String frameKey = requestId == null ? null : "ws:" + sessionId + ":" + requestId;
                long conversation = ChatInput.id(ChatInput.text(body, "conversationId", true));
                yield ChatSocketFrame.success("ACK", requestId, messages.send(user, conversation, ChatInput.message(body, frameKey)));
            }
            case "READ" -> ChatSocketFrame.success("READ_OK", requestId, messages.markRead(user,
                    ChatInput.id(ChatInput.text(body, "conversationId", true)),
                    ChatInput.id(ChatInput.text(body, "lastReadMessageId", true))));
            case "PING" -> ChatSocketFrame.success("PONG", requestId, null);
            default -> throw ApiException.invalid("不支持的消息类型");
        };
    }

    private void error(ChatSocketSessions.Connection connection, String requestId, ApiException exception) {
        if (!connection.authenticated() || exception.status() == 401 || exception.code() == 40302 || exception.status() == 429) {
            sessions.reject(connection, requestId, exception);
        } else {
            sessions.sendAuthenticated(connection, () -> ChatSocketFrame.error(requestId, exception.code(), exception.getMessage()));
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        var connection = sessions.find(session);
        if (connection != null) sessions.close(connection, CloseStatus.NOT_ACCEPTABLE);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        var connection = sessions.find(session);
        if (connection != null) sessions.close(connection, CloseStatus.SERVER_ERROR);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        sessions.remove(session);
    }
}
