package com.momentsync.chat;

import jakarta.websocket.Session;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.adapter.NativeWebSocketSession;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;

@TestPropertySource(properties = "moment.chat.websocket.send-timeout-ms=250")
class ChatWebSocketNativeLimitsIntegrationTest extends ChatSocketIntegrationFixture {
    @MockitoSpyBean ChatSocketSessions sessions;

    @Test
    void realTomcatConnectionBoundsLoneBlockingWriteWithConfiguredLongTimeout() throws Exception {
        try (Client client = auth(3001)) {
            client.await("CHAT_UNREAD_COUNT");
            ArgumentCaptor<WebSocketSession> admitted = ArgumentCaptor.forClass(WebSocketSession.class);
            verify(sessions).register(admitted.capture());
            assertThat(admitted.getValue()).isInstanceOf(NativeWebSocketSession.class);
            var nativeSession = (NativeWebSocketSession) admitted.getValue();
            Session transport = nativeSession.getNativeSession(Session.class);
            assertThat(transport).isNotNull();
            assertThat(transport.getClass().getName()).startsWith("org.apache.tomcat.websocket.");
            // Tomcat's BasicRemote reads this Long for each blocking send. The Spring decorator alone
            // only detects elapsed-time overruns when another send contends for its flush lock.
            assertThat(transport.getUserProperties().get("org.apache.tomcat.websocket.BLOCKING_SEND_TIMEOUT"))
                    .isInstanceOf(Long.class).isEqualTo(250L);
        }
    }
}
