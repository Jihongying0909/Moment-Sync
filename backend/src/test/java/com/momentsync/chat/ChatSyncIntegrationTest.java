package com.momentsync.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

class ChatSyncIntegrationTest extends ChatSocketIntegrationFixture {
    private static final Logger log = LoggerFactory.getLogger(ChatSyncIntegrationTest.class);
    private static final String CHATS = "/api/chats/conversations";
    private static final long A = 3001;
    private static final long B = 3002;

    @Test
    void lostAckAndHttpRetryReturnOneMessageAndOneUnread() throws Exception {
        long id = direct();
        String path = CHATS + "/" + id + "/messages";
        String command = """
                {"type":"SEND","conversationId":"%d","messageType":"TEXT","content":"你好",
                 "requestId":"send-1","clientMessageId":"a-123"}
                """.formatted(id);
        try (Client receiver = auth(B)) {
            String first;
            try (Client sender = auth(A)) {
                sender.raw(command);
                first = receiver.await("MESSAGE").requiredAt("/data/id").asText();
            }
            String body = """
                    {"messageType":"TEXT","content":"你好","clientMessageId":"a-123"}
                    """;
            var retry = request("POST", path, A, body);
            assertThat(retry.statusCode()).isEqualTo(200);
            assertThat(json.readTree(retry.body()).at("/data/id").asText()).isEqualTo(first);
            assertThat(request("POST", path, A, body.replace("你好", "不同内容")).statusCode()).isEqualTo(409);
            assertThat(messages.unreadCount(B)).isOne();
            assertThat(messages.history(B, id, null, 20).items()).hasSize(1);
            drainWorkers();
            receiver.assertAbsent("MESSAGE");
            log.info("chat-sync WS message={} HTTP retry={} unread={}", first,
                    json.readTree(retry.body()).requiredAt("/data/id").asText(), messages.unreadCount(B));
        }
    }

    @Test
    void duplicateFrameIsAcknowledgedButNewRequestWithSameTextIsDelivered() throws Exception {
        long id = direct();
        try (Client sender = auth(A)) {
            String first = sendAndAck(sender, id, "send-1");
            assertThat(sendAndAck(sender, id, "send-1")).isEqualTo(first);
            assertThat(sendAndAck(sender, id, "send-2")).isNotEqualTo(first);
            assertThat(messages.unreadCount(B)).isEqualTo(2);
        }
    }

    @Test
    void reconnectResumesClientMessageIdsButStartsANewFrameSequence() throws Exception {
        long id = direct();
        var command = Map.of("type", "SEND", "conversationId", Long.toString(id), "messageType", "TEXT",
                "content", "你好", "clientMessageId", "stable-1");
        String legacy;
        String keyed;
        try (Client first = auth(A)) {
            legacy = sendAndAck(first, id, "send-1");
            first.send(command);
            keyed = first.await("ACK").requiredAt("/data/id").asText();
        }
        try (Client next = auth(A)) {
            next.send(command);
            assertThat(next.await("ACK").requiredAt("/data/id").asText()).isEqualTo(keyed);
            assertThat(sendAndAck(next, id, "send-1")).isNotEqualTo(legacy);
        }
        assertThat(messages.unreadCount(B)).isEqualTo(3);
    }

    @Test
    void reconnectReconcilesHistorySummaryAndIndependentUnreadCounts() throws Exception {
        long id = direct();
        String path = CHATS + "/" + id + "/messages";
        try (Client sender = auth(A)) {
            String online;
            try (Client receiver = auth(B)) {
                online = sendAndAck(sender, id, "online");
                assertThat(receiver.await("MESSAGE").at("/data/id").asText()).isEqualTo(online);
                read(receiver, id, online);
            }
            String first = sendAndAck(sender, id, "offline-1");
            String second = sendAndAck(sender, id, "offline-2");
            social.follow(A, B);
            drainWorkers();

            JsonNode page = getData(path + "?pageSize=2");
            assertThat(page.at("/items/0/id").asText()).isEqualTo(second);
            assertThat(page.at("/items/1/id").asText()).isEqualTo(first);
            assertThat(getData(path + "?beforeId=" + page.path("nextBeforeId").asText())
                    .at("/items/0/id").asText()).isEqualTo(online);
            JsonNode summary = getData(CHATS).at("/items/0");
            assertThat(summary.at("/lastMessage/id").asText()).isEqualTo(second);
            assertThat(summary.path("unreadCount").asInt()).isEqualTo(2);

            try (Client reconnected = auth(B)) {
                int chats = reconnected.await("CHAT_UNREAD_COUNT").requiredAt("/data/count").asInt();
                int notices = reconnected.await("NOTIFICATION_UNREAD_COUNT").requiredAt("/data/count").asInt();
                assertThat(chats).isEqualTo(2);
                assertThat(notices).isOne();
                read(reconnected, id, second);
                assertThat(getData(CHATS).at("/items/0/unreadCount").asInt(-1)).isZero();
                assertThat(getData("/api/notifications/unread-count").path("count").asInt()).isOne();
                assertThat(request("PUT", "/api/notifications/read-all", B, null).statusCode()).isEqualTo(200);
                assertThat(reconnected.await("NOTIFICATION_UNREAD_COUNT").at("/data/count").asInt(-1)).isZero();
                reconnected.send(send(id, "收到", "reply"));
                String reply = reconnected.await("ACK").requiredAt("/data/id").asText();
                var received = sender.await(node -> "MESSAGE".equals(node.path("type").asText())
                        && reply.equals(node.at("/data/id").asText()));
                assertThat(received.requiredAt("/data/senderId").asLong()).isEqualTo(B);
                log.info("chat-sync A->B online={} offline=[{},{}] reconnect chat={} notification={} read=0/0 B->A={}",
                        online, first, second, chats, notices, reply);
            }
        }
    }

    @Test
    void retryCannotReplayAPreviousMembershipPeriod() throws Exception {
        String id = conversations.createGroup(A, "联调", List.of(B, 3003L)).id();
        String path = CHATS + "/" + id + "/messages";
        String body = """
                {"messageType":"TEXT","content":"入群","clientMessageId":"group-1"}
                """;
        assertThat(request("POST", path, B, body).statusCode()).isEqualTo(200);
        members.kick(A, Long.parseLong(id), B);
        assertThat(request("POST", path, B, body).statusCode()).isEqualTo(403);
        members.invite(A, Long.parseLong(id), List.of(B));
        assertThat(request("POST", path, B, body).statusCode()).isEqualTo(409);
        assertThat(getData(path).required("items")).isEmpty();
    }

    private JsonNode getData(String path) throws Exception {
        var response = request("GET", path, B, null);
        assertThat(response.statusCode()).isEqualTo(200);
        return json.readTree(response.body()).required("data");
    }

    private String sendAndAck(Client sender, long conversation, String requestId) throws Exception {
        sender.send(send(conversation, "你好", requestId));
        return sender.await("ACK").requiredAt("/data/id").asText();
    }

    private void read(Client receiver, long id, String last) throws Exception {
        receiver.send(Map.of("type", "READ", "conversationId", Long.toString(id), "lastReadMessageId", last));
        assertThat(receiver.await("READ_OK").at("/data/unreadCount").asInt(-1)).isZero();
    }
}
