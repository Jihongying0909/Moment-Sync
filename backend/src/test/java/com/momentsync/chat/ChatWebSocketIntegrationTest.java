package com.momentsync.chat;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.nio.ByteBuffer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

@TestPropertySource(properties = {
        "CORS_ALLOWED_ORIGINS=http://localhost:5173,https://web.example.org,https://admin.example.org",
        "moment.chat.cloud-origin=https://gateway.example.org"
})
class ChatWebSocketIntegrationTest extends ChatSocketIntegrationFixture {
    @Test
    void authenticatesOnlyFirstFrameAndEmitsFreshCounts() throws Exception {
        try (Client client = auth(3001)) {
            assertThat(client.await("CHAT_UNREAD_COUNT").path("data").path("count").asLong()).isZero();
            assertThat(client.await("NOTIFICATION_UNREAD_COUNT").path("data").path("count").asLong()).isZero();
            client.send(Map.of("type", "PING", "requestId", "ping-1"));
            assertThat(client.await("PONG").path("requestId").asText()).isEqualTo("ping-1");
            client.send(Map.of("type", "AUTH", "token", tokens.issue(3002)));
            assertThat(client.await("ERROR").path("code").asInt()).isEqualTo(40001);
            assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
        }
        try (Client client = connect()) {
            client.send(Map.of("type", "PING", "userId", "3001"));
            assertThat(client.await("ERROR").path("code").asInt()).isEqualTo(40101);
            assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
        }
    }

    @Test
    void rejectsInvalidExpiredWrongIssuerAndMissingExpirationTokens() throws Exception {
        for (String token : List.of("invalid.jwt", invalidSignature(), customToken("moment-ws-test", Instant.now().minusSeconds(5)),
                customToken("wrong-issuer", Instant.now().plusSeconds(60)), customToken("moment-ws-test", null))) {
            try (Client client = connect()) {
                client.send(Map.of("type", "AUTH", "token", token));
                assertThat(client.await("ERROR").path("code").asInt()).isEqualTo(40101);
                assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
            }
        }
    }

    @Test
    void initialCountsOnlyGoToTheNewConnection() throws Exception {
        try (Client first = auth(3002)) {
            first.await("CHAT_UNREAD_COUNT");
            first.await("NOTIFICATION_UNREAD_COUNT");
            try (Client second = auth(3002)) {
                second.await("CHAT_UNREAD_COUNT");
                second.await("NOTIFICATION_UNREAD_COUNT");
                first.assertAbsent("CHAT_UNREAD_COUNT");
                first.assertAbsent("NOTIFICATION_UNREAD_COUNT");
            }
        }
    }

    @Test
    void accountMutationsRevokeCommandsAndOutgoingPushes() throws Exception {
        for (String mutation : List.of("credential_version=1", "status='DISABLED'", "role='INVALID'")) {
            jdbc.update("UPDATE `user` SET credential_version=0,status='ACTIVE',role='USER' WHERE id=3002");
            try (Client command = auth(3002); Client push = auth(3002)) {
                command.await("CHAT_UNREAD_COUNT");
                push.await("NOTIFICATION_UNREAD_COUNT");
                jdbc.update("UPDATE `user` SET " + mutation + " WHERE id=3002");
                command.send(Map.of("type", "PING"));
                int code = mutation.contains("DISABLED") ? 40302 : 40101;
                assertThat(command.await("ERROR").path("code").asInt()).isEqualTo(code);
                new TransactionTemplate(transactions).executeWithoutResult(status ->
                        events.publishEvent(new com.momentsync.notification.NotificationChanged(3002)));
                assertThat(push.await("ERROR").path("code").asInt()).isEqualTo(code);
                assertThat(push.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
            } finally {
                jdbc.update("UPDATE `user` SET credential_version=0,status='ACTIVE',role='USER' WHERE id=3002");
            }
        }
    }


    @Test
    void rejectsDisabledRoleAndRevokedTokensAtInitialAuthentication() throws Exception {
        for (String mutation : List.of("credential_version=1", "status='DISABLED'", "role='INVALID'")) {
            String token = tokens.issue(3001);
            try (Client client = connect()) {
                jdbc.update("UPDATE `user` SET " + mutation + " WHERE id=3001");
                client.send(Map.of("type", "AUTH", "token", token));
                assertThat(client.await("ERROR").path("code").asInt()).isEqualTo(mutation.contains("DISABLED") ? 40302 : 40101);
            } finally {
                jdbc.update("UPDATE `user` SET credential_version=0,status='ACTIVE',role='USER' WHERE id=3001");
            }
        }
    }

    @Test
    void sendsOncePersistsAndPushesToBothClientsWithTrustedSender() throws Exception {
        long conversation = direct();
        try (Client sender = auth(3001); Client receiver = auth(3002); Client second = auth(3002); Client outsider = auth(3003)) {
            receiver.await("CHAT_UNREAD_COUNT");
            second.await("CHAT_UNREAD_COUNT");
            sender.send(send(conversation, "first", "send-1"));
            JsonNode ack = sender.await("ACK");
            assertThat(ack.path("requestId").asText()).isEqualTo("send-1");
            String id = ack.path("data").path("id").asText();
            for (Client client : List.of(sender, receiver, second)) {
                JsonNode delivered = client.await("MESSAGE").path("data");
                assertThat(delivered.path("id").asText()).isEqualTo(id);
                assertThat(delivered.path("senderId").asText()).isEqualTo("3001");
            }
            assertThat(messages.history(3002, conversation, null, 20).items()).hasSize(1);
            assertThat(receiver.await(node -> node.path("type").asText().equals("CHAT_UNREAD_COUNT") && node.path("data").path("count").asLong() == 1)).isNotNull();
            outsider.send(send(conversation, "forbidden", "idor"));
            assertThat(outsider.await("ERROR").path("code").asInt()).isEqualTo(40301);
            outsider.assertAbsent("MESSAGE");
            receiver.send(Map.of("type", "READ", "conversationId", Long.toString(conversation), "lastReadMessageId", id, "requestId", "read-1"));
            assertThat(receiver.await("READ_OK").path("data").path("unreadCount").asLong()).isZero();
            assertThat(second.await(node -> node.path("type").asText().equals("CHAT_UNREAD_COUNT") && node.path("data").path("count").asLong() == 0)).isNotNull();
        }
    }

    @Test
    void httpFallbackSendsThroughSameCommitPushAndHistory() throws Exception {
        long conversation = direct();
        try (Client receiver = auth(3002)) {
            var response = request("POST", "/api/chats/conversations/" + conversation + "/messages", 3001,
                    "{\"messageType\":\"TEXT\",\"content\":\"HTTP fallback\"}");
            assertThat(response.statusCode()).isEqualTo(200);
            JsonNode delivered = receiver.await("MESSAGE").path("data");
            assertThat(delivered.path("content").asText()).isEqualTo("HTTP fallback");
            var history = request("GET", "/api/chats/conversations/" + conversation + "/messages", 3002, null);
            assertThat(history.statusCode()).isEqualTo(200);
            assertThat(history.body()).contains(delivered.path("id").asText());
        }
    }

    @Test
    void malformedAndWrongTypedCommandsReturn400WithoutClosingAuthenticatedSocket() throws Exception {
        try (Client client = auth(3001)) {
            for (String body : List.of("[1]", "{", "{}{}", "{\"type\":12}", "{\"type\":\"UNKNOWN\"}",
                    "{\"type\":\"SEND\",\"conversationId\":1}", "{\"type\":\"SEND\",\"conversationId\":\"1\",\"messageType\":{}}",
                    "{\"type\":\"PING\",\"requestId\":3}", "{\"type\":\"READ\",\"conversationId\":\"01\"}")) {
                client.raw(body);
                assertThat(client.await("ERROR").path("code").asInt()).isEqualTo(40001);
            }
            client.send(Map.of("type", "PING"));
            client.await("PONG");
        }
    }

    @Test
    void oversizeFragmentedAndBinaryFramesAreRejected() throws Exception {
        try (Client client = auth(3001)) {
            client.socket.sendText("x".repeat(9000), false).join();
            client.socket.sendText("x".repeat(9000), true).join();
            assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1009);
        }
        try (Client client = auth(3001)) {
            client.raw("{\"type\":\"SEND\",\"content\":\"" + "中".repeat(6000) + "\"}");
            assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1009);
        }
        try (Client client = auth(3001)) {
            client.socket.sendBinary(ByteBuffer.wrap(new byte[] {1, 2}), true).join();
            assertThat(client.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1003);
        }
    }

    @Test
    void idleUnauthenticatedAndExpiredAuthenticatedSessionsClose() throws Exception {
        try (Client client = connect()) {
            assertThat(client.closed.get(4, TimeUnit.SECONDS)).isEqualTo(1008);
        }
        try (Client client = connect()) {
            client.send(Map.of("type", "AUTH", "token", customToken("moment-ws-test", Instant.now().plusSeconds(2))));
            client.await("AUTH_OK");
            assertThat(client.closed.get(4, TimeUnit.SECONDS)).isEqualTo(1008);
        }
    }

    @Test
    void webAndMiniappCanAuthenticateAtTheSameTime() throws Exception {
        long user = 3001;
        for (String origin : List.of("https://web.example.org", "https://gateway.example.org")) {
            Client client = new Client();
            client.socket = http.newWebSocketBuilder().header("Origin", origin)
                    .buildAsync(URI.create(wsUrl()), client).join();
            clients.add(client);
            client.send(Map.of("type", "AUTH", "token", tokens.issue(user++)));
            client.await("AUTH_OK");
        }
    }

    @Test
    void browserCorsAllowsBothSitesButStillRequiresBearerForProfile() throws Exception {
        URI api = URI.create("http://127.0.0.1:" + port + "/api/");
        for (String origin : List.of("https://web.example.org", "https://admin.example.org")) {
            String login = origin.contains("admin.") ? "admin/auth/login" : "auth/login";
            var preflight = HttpRequest.newBuilder(api.resolve(login))
                    .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                    .header("Origin", origin)
                    .header("Access-Control-Request-Method", "POST")
                    .header("Access-Control-Request-Headers", "authorization,content-type").build();
            var result = http.send(preflight, HttpResponse.BodyHandlers.discarding());
            assertThat(result.statusCode()).isEqualTo(200);
            assertThat(result.headers().firstValue("Access-Control-Allow-Origin")).contains(origin);
            assertThat(result.headers().firstValue("Access-Control-Allow-Headers").orElseThrow())
                    .containsIgnoringCase("authorization").containsIgnoringCase("content-type");
        }
        var profile = HttpRequest.newBuilder(api.resolve("users/me")).header("Origin", "https://web.example.org");
        assertThat(http.send(profile.build(), HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(401);
        profile.header("Authorization", "Bearer " + tokens.issue(3001));
        assertThat(http.send(profile.build(), HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(200);
        // The extra miniapp origin is for WebSocket only.
        profile.setHeader("Origin", "https://gateway.example.org");
        assertThat(http.send(profile.build(), HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(403);
    }

    @Test
    void rejectsUntrustedOriginsButAllowsConfiguredAndAbsentOrigins() throws Exception {
        CompletableFuture<WebSocket> rejected = http.newWebSocketBuilder().header("Origin", "https://untrusted.invalid")
                .buildAsync(URI.create(wsUrl()), new WebSocket.Listener() {});
        assertThatThrownBy(() -> rejected.join()).hasCauseInstanceOf(WebSocketHandshakeException.class);
        Client listener = new Client();
        listener.socket = http.newWebSocketBuilder().header("Origin", "http://localhost:5173")
                .header("Authorization", "Bearer irrelevant-because-first-frame-is-mandatory")
                .buildAsync(URI.create(wsUrl()), listener).join();
        clients.add(listener);
        listener.send(Map.of("type", "AUTH", "token", tokens.issue(3001)));
        listener.await("AUTH_OK");
    }

    @Test
    void enforcesSessionLimitAndReleasesClosedSlots() throws Exception {
        try (Client first = auth(3001); Client second = auth(3001); Client excess = connect()) {
            excess.send(Map.of("type", "AUTH", "token", tokens.issue(3001)));
            assertThat(excess.await("ERROR").path("code").asInt()).isEqualTo(42901);
            assertThat(excess.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
            first.socket.sendClose(1000, "done").join();
            first.closed.get(3, TimeUnit.SECONDS);
            try (Client replacement = auth(3001)) { replacement.await("CHAT_UNREAD_COUNT"); }
        }
    }

    @Test
    void concurrentPushesReachAllUserSessionsWithoutDuplicateInserts() throws Exception {
        long conversation = direct();
        try (Client first = auth(3002); Client second = auth(3002)) {
            var a = CompletableFuture.runAsync(() -> messages.send(3001, conversation, new SendChatMessage("TEXT", "A", null)));
            var b = CompletableFuture.runAsync(() -> messages.send(3001, conversation, new SendChatMessage("TEXT", "B", null)));
            CompletableFuture.allOf(a, b).get(5, TimeUnit.SECONDS);
            for (Client client : List.of(first, second)) {
                String one = client.await("MESSAGE").path("data").path("id").asText();
                String two = client.await("MESSAGE").path("data").path("id").asText();
                assertThat(one).isNotEqualTo(two);
            }
            assertThat(messages.history(3001, conversation, null, 20).items()).hasSize(2);
        }
    }

    @Test
    void queuedMessagesRecheckKickLeaveAndRejoinPeriodBeforeDelivery() throws Exception {
        long group = Long.parseLong(conversations.createGroup(3001, "ws-group", List.of(3002L, 3003L)).id());
        try (Client removed = auth(3002); Client healthy = auth(3003)) {
            removed.await("NOTIFICATION_UNREAD_COUNT");
            healthy.await("NOTIFICATION_UNREAD_COUNT");
            drainWorkers();
            withBlockedPushes(() -> {
                messages.send(3001, group, new SendChatMessage("TEXT", "queued-before-kick", null));
                members.kick(3001, group, 3002);
                members.invite(3001, group, List.of(3002L));
            });
            healthy.await("MESSAGE");
            drainWorkers();
            removed.assertAbsent("MESSAGE");
            removed.await("CONVERSATIONS_CHANGED");
            members.leave(3002, group);
            removed.send(send(group, "no longer member", "leave"));
            assertThat(removed.await("ERROR").path("code").asInt()).isEqualTo(40301);
            messages.send(3001, group, new SendChatMessage("TEXT", "after-leave", null));
            healthy.await("MESSAGE");
            removed.assertAbsent("MESSAGE");
            assertThat(request("GET", "/api/chats/conversations/" + group + "/messages", 3002, null).statusCode()).isEqualTo(403);
        }
    }

    @Test
    void nonFriendDirectAllowsOneReplyEachOverWebSocketThenBlocksSecondMessage() throws Exception {
        long conversation = direct();
        try (Client sender = auth(3001); Client removed = auth(3002)) {
            sender.await("NOTIFICATION_UNREAD_COUNT");
            removed.await("NOTIFICATION_UNREAD_COUNT");
            drainWorkers();
            social.unfriend(3001, 3002);
            sender.send(send(conversation, "stranger-hello", "greet-1"));
            assertThat(sender.await("ACK").at("/data/content").asText()).isEqualTo("stranger-hello");
            assertThat(removed.await("MESSAGE").at("/data/content").asText()).isEqualTo("stranger-hello");
            sender.send(send(conversation, "stranger-second-blocked", "greet-2"));
            assertThat(sender.await("ERROR").path("code").asInt()).isEqualTo(40301);

            removed.send(send(conversation, "stranger-reply-once", "reply-1"));
            assertThat(removed.await("ACK").at("/data/content").asText()).isEqualTo("stranger-reply-once");
            removed.send(send(conversation, "stranger-reply-second-blocked", "reply-2"));
            assertThat(removed.await("ERROR").path("code").asInt()).isEqualTo(40301);
            assertThat(request("GET", "/api/chats/conversations/" + conversation + "/messages", 3002, null).statusCode()).isEqualTo(200);
        }
    }

    @Test
    void followNotificationAndReadAllPushFreshCountsOnlyAfterCommit() throws Exception {
        try (Client receiver = auth(3002)) {
            receiver.await("NOTIFICATION_UNREAD_COUNT");
            social.follow(3001, 3002);
            assertThat(receiver.await(node -> node.path("type").asText().equals("NOTIFICATION_UNREAD_COUNT")
                    && node.path("data").path("count").asLong() == 1)).isNotNull();
            notifications.readAll(3002);
            assertThat(receiver.await(node -> node.path("type").asText().equals("NOTIFICATION_UNREAD_COUNT")
                    && node.path("data").path("count").asLong() == 0)).isNotNull();
        }
    }

    @Test
    void rollbackProducesNeitherMessageNorNotificationPush() throws Exception {
        long conversation = direct();
        try (Client receiver = auth(3002)) {
            receiver.await("NOTIFICATION_UNREAD_COUNT");
            drainWorkers();
            new TransactionTemplate(transactions).executeWithoutResult(status -> {
                messages.send(3001, conversation, new SendChatMessage("TEXT", "rolled-back", null));
                social.follow(3001, 3002);
                status.setRollbackOnly();
            });
            drainWorkers();
            receiver.assertAbsent("MESSAGE");
            receiver.assertAbsent("NOTIFICATION_UNREAD_COUNT");
            assertThat(messages.history(3002, conversation, null, 20).items()).isEmpty();
            assertThat(notifications.unreadCount(3002)).isZero();
        }
    }

    @Test
    void publicPostCardIsResolvedForSenderAndRecipient() throws Exception {
        long conversation = direct();
        try (Client client = auth(3001); Client receiver = auth(3002)) {
            client.send(Map.of("type", "SEND", "conversationId", Long.toString(conversation), "messageType", "POST_CARD", "refPostId", "1"));
            assertThat(client.await("ACK").at("/data/postCard/title").asText()).isEqualTo("图书馆学习记录");
            assertThat(receiver.await("MESSAGE").at("/data/postCard/author/id").asText()).isEqualTo("2");
        }
    }

    @Test
    void globalConnectionAdmissionIsBoundedAndClosedConnectionsReleaseCapacity() throws Exception {
        List<Client> pending = new ArrayList<>();
        try {
            for (int i = 0; i < 8; i++) pending.add(connect());
            Client excess = connect();
            assertThat(excess.closed.get(3, TimeUnit.SECONDS)).isEqualTo(1008);
            pending.get(0).close();
            try (Client replacement = auth(3001)) { replacement.await("CHAT_UNREAD_COUNT"); }
        } finally {
            for (Client client : pending) client.close();
        }
    }

    private String invalidSignature() {
        String token = tokens.issue(3001);
        int signatureStart = token.lastIndexOf('.') + 1;
        char replacement = token.charAt(signatureStart) == 'A' ? 'B' : 'A';
        return token.substring(0, signatureStart) + replacement + token.substring(signatureStart + 1);
    }

    @Test
    void fullPushQueueDropsHintsWithoutFailingCommittedHttpSend() throws Exception {
        long conversation = direct();
        CountDownLatch queueDrained = new CountDownLatch(1);
        try (Client receiver = auth(3002)) {
            receiver.await("NOTIFICATION_UNREAD_COUNT");
            drainWorkers();
            withBlockedPushes(() -> {
                for (int i = 0; i < 255; i++) executor.execute(() -> { });
                executor.execute(queueDrained::countDown);
                try {
                    assertThat(request("POST", "/api/chats/conversations/" + conversation + "/messages", 3001,
                            "{\"messageType\":\"TEXT\",\"content\":\"queue full\"}").statusCode()).isEqualTo(200);
                } catch (Exception exception) { throw new AssertionError(exception); }
            });
            assertThat(queueDrained.await(3, TimeUnit.SECONDS)).isTrue();
            drainWorkers();
            receiver.assertAbsent("MESSAGE");
            assertThat(messages.history(3002, conversation, null, 20).items()).hasSize(1);
        }
    }

}
