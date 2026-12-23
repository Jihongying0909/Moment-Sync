package com.momentsync.chat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.notification.NotificationService;
import com.momentsync.user.SocialService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "server.address=127.0.0.1", "moment.auth.secret=test-only-fixed-secret-for-chat-sockets",
        "moment.auth.issuer=moment-ws-test", "moment.chat.websocket.auth-timeout-ms=1500",
        "moment.chat.websocket.maintenance-interval-ms=50", "moment.chat.websocket.max-connections=8", "moment.chat.websocket.max-sessions-per-user=2"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
abstract class ChatSocketIntegrationFixture {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired JwtEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired ChatConversations conversations;
    @Autowired ChatMembers members;
    @Autowired ChatMessages messages;
    @Autowired SocialService social;
    @Autowired NotificationService notifications;
    @Autowired PlatformTransactionManager transactions;
    @Autowired @Qualifier("chatSocketExecutor") ThreadPoolTaskExecutor executor;
    final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    final List<Client> clients = new ArrayList<>();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("WS_TEST_DB_URL", "jdbc:h2:mem:ws;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week2_test_* database for WebSocket tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("WS_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("WS_TEST_DB_PASSWORD", ""));
        registry.add("moment.media.directory", () -> Path.of("target", "test-media", "ws").toString());
    }

    @BeforeAll
    void initialize() throws Exception {
        for (String file : List.of("../database/schema.sql", "../database/seed.sql")) {
            String sql = Files.readString(Path.of(file)).replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        }
    }

    @BeforeEach
    void fixture() throws Exception {
        drainWorkers();
        for (long id : jdbc.queryForList("SELECT id FROM chat_conversation WHERE owner_id BETWEEN 3001 AND 3006 OR direct_key='3001:3002'", Long.class)) {
            jdbc.update("DELETE FROM chat_message WHERE conversation_id=?", id);
            jdbc.update("DELETE FROM chat_member WHERE conversation_id=?", id);
            jdbc.update("DELETE FROM chat_conversation WHERE id=?", id);
        }
        jdbc.update("DELETE FROM notification WHERE user_id BETWEEN 3001 AND 3006");
        jdbc.update("DELETE FROM friendship WHERE user_id BETWEEN 3001 AND 3006 OR friend_id BETWEEN 3001 AND 3006");
        jdbc.update("DELETE FROM user_follow WHERE follower_id BETWEEN 3001 AND 3006 OR followee_id BETWEEN 3001 AND 3006");
        for (long id = 3001; id <= 3006; id++) {
            if (jdbc.update("UPDATE `user` SET role='USER',status='ACTIVE',credential_version=0 WHERE id=?", id) == 0) {
                jdbc.update("INSERT INTO `user`(id,username,password_hash,nickname,role,status) VALUES(?,?,'unusable-test-password',?,'USER','ACTIVE')", id, "ws-" + id, "同学" + id);
            }
        }
        for (long from = 3001; from <= 3006; from++) {
            for (long to = 3001; to <= 3006; to++) if (from != to) jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES(?,?)", from, to);
        }
    }

    @AfterEach
    void closeClients() throws Exception {
        for (Client client : clients) client.socket.abort();
        clients.clear();
        drainWorkers();
    }

    @Autowired org.springframework.context.ApplicationEventPublisher events;

    long direct() { return Long.parseLong(conversations.openDirect(3001, 3002).id()); }
    Map<String, Object> send(long conversation, String content, String requestId) {
        return Map.of("type", "SEND", "conversationId", Long.toString(conversation), "messageType", "TEXT", "content", content,
                "requestId", requestId, "senderId", "3006", "userId", "3006");
    }
    String wsUrl() { return "ws://127.0.0.1:" + port + "/ws/chat"; }
    Client connect() {
        Client client = new Client();
        client.socket = http.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(3)).buildAsync(URI.create(wsUrl()), client).join();
        clients.add(client);
        return client;
    }
    Client auth(long user) throws Exception {
        Client client = connect();
        client.send(Map.of("type", "AUTH", "token", tokens.issue(user), "requestId", "auth"));
        assertThat(client.await("AUTH_OK").path("data").path("userId").asText()).isEqualTo(Long.toString(user));
        return client;
    }
    String customToken(String issuer, Instant expiresAt) {
        var builder = JwtClaimsSet.builder().issuer(issuer).subject("3001").issuedAt(Instant.now().minusSeconds(10));
        if (expiresAt != null) builder.expiresAt(expiresAt);
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), builder.build())).getTokenValue();
    }
    HttpResponse<String> request(String method, String path, long user, String body) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(5)).header("Authorization", "Bearer " + tokens.issue(user));
        if (body != null) builder.header("Content-Type", "application/json");
        return http.send(builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    void withBlockedPushes(Runnable action) throws Exception {
        CountDownLatch entered = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        for (int i = 0; i < 2; i++) executor.execute(() -> {
            entered.countDown();
            try { if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("worker timeout"); }
            catch (InterruptedException exception) { Thread.currentThread().interrupt(); }
        });
        try {
            assertThat(entered.await(3, TimeUnit.SECONDS)).isTrue();
            action.run();
        } finally { release.countDown(); }
    }
    void drainWorkers() throws Exception {
        // Two barriers ensure both worker lanes have passed all previously queued work.
        CountDownLatch reached = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        for (int i = 0; i < 2; i++) executor.execute(() -> {
            reached.countDown();
            try { release.await(5, TimeUnit.SECONDS); }
            catch (InterruptedException exception) { Thread.currentThread().interrupt(); }
        });
        try { assertThat(reached.await(5, TimeUnit.SECONDS)).isTrue(); }
        finally { release.countDown(); }
    }

    final class Client implements WebSocket.Listener, AutoCloseable {
        final BlockingQueue<JsonNode> received = new ArrayBlockingQueue<>(512);
        final List<JsonNode> pending = new ArrayList<>();
        final StringBuilder text = new StringBuilder();
        final CompletableFuture<Integer> closed = new CompletableFuture<>();
        WebSocket socket;

        @Override public void onOpen(WebSocket socket) { socket.request(1); }
        @Override public CompletionStage<?> onText(WebSocket socket, CharSequence part, boolean last) {
            text.append(part);
            if (last) {
                try {
                    if (!received.offer(json.readTree(text.toString()))) closed.completeExceptionally(new IllegalStateException("client queue full"));
                } catch (Exception exception) { closed.completeExceptionally(exception); }
                text.setLength(0);
            }
            socket.request(1);
            return CompletableFuture.completedFuture(null);
        }
        @Override public CompletionStage<?> onClose(WebSocket socket, int status, String reason) { closed.complete(status); return CompletableFuture.completedFuture(null); }
        @Override public void onError(WebSocket socket, Throwable error) { closed.completeExceptionally(error); }
        void send(Object body) throws Exception { raw(json.writeValueAsString(body)); }
        void raw(String body) { socket.sendText(body, true).join(); }
        JsonNode await(String type) throws Exception { return await(node -> node.path("type").asText().equals(type)); }
        JsonNode await(Predicate<JsonNode> predicate) throws Exception {
            for (int i = 0; i < pending.size(); i++) if (predicate.test(pending.get(i))) return pending.remove(i);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (System.nanoTime() < deadline) {
                JsonNode node = received.poll(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                if (node == null) break;
                if (predicate.test(node)) return node;
                pending.add(node);
            }
            throw new AssertionError("Expected frame missing; received frame types: " + pending.stream().map(node -> node.path("type").asText()).toList());
        }
        void assertAbsent(String type) throws Exception {
            received.drainTo(pending);
            assertThat(pending).noneMatch(node -> node.path("type").asText().equals(type));
            long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(250);
            while (System.nanoTime() < deadline) {
                JsonNode node = received.poll(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                if (node == null) break;
                assertThat(node.path("type").asText()).isNotEqualTo(type);
                pending.add(node);
            }
        }
        @Override public void close() throws Exception {
            if (!closed.isDone() && !socket.isOutputClosed()) {
                socket.sendClose(1000, "done").handle((ignored, failure) -> {
                    if (failure != null && !closed.isDone()) throw new java.util.concurrent.CompletionException(failure);
                    return null;
                }).join();
            }
            closed.get(3, TimeUnit.SECONDS);
        }
    }
}
