package com.momentsync.chat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.user.SocialService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
abstract class ChatIntegrationFixture {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired ChatConversations conversations;
    @Autowired ChatMembers members;
    @Autowired ChatMessages messages;
    @Autowired SocialService social;
    @Autowired PlatformTransactionManager transactions;
    @Autowired DataSource dataSource;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("CHAT_TEST_DB_URL", "jdbc:h2:mem:chat;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week2_test_* database for chat tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("CHAT_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("CHAT_TEST_DB_PASSWORD", ""));
        registry.add("moment.media.directory", () -> Path.of("target", "test-media", "chat").toString());
    }

    @BeforeAll
    void initialize() throws Exception {
        for (Path path : List.of(Path.of("../database/schema.sql"), Path.of("../database/seed.sql"))) {
            String sql = Files.readString(path).replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        }
        // Dedicated test DB may already hold older V2 tables; apply the additive migration once if needed.
        try (var connection = dataSource.getConnection();
                var columns = connection.getMetaData().getColumns(connection.getCatalog(), null, "chat_member", "joined_after_message_id")) {
            if (!columns.next()) jdbc.execute("ALTER TABLE chat_member ADD COLUMN joined_after_message_id BIGINT NOT NULL DEFAULT 0");
        }
    }

    @BeforeEach
    void fixture() {
        clean();
        for (long id = 2001; id <= 2006; id++) {
            int updated = jdbc.update("UPDATE `user` SET username=?,password_hash='unusable-test-password',nickname=?,role='USER',status='ACTIVE',credential_version=0 WHERE id=?",
                    "chat-" + id, "聊天同学" + id, id);
            if (updated == 0) jdbc.update("INSERT INTO `user`(id,username,password_hash,nickname,role,status) VALUES (?,?,'unusable-test-password',?,'USER','ACTIVE')", id, "chat-" + id, "聊天同学" + id);
        }
        for (long from = 2001; from <= 2006; from++) {
            for (long to = 2001; to <= 2006; to++) if (from != to) jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES(?,?)", from, to);
        }
    }

    void clean() {
        List<Long> ids = jdbc.queryForList("""
                SELECT c.id FROM chat_conversation c WHERE c.owner_id BETWEEN 2001 AND 2006
                OR c.direct_key='2001:2002' OR EXISTS(SELECT 1 FROM chat_member m WHERE m.conversation_id=c.id AND m.user_id BETWEEN 2001 AND 2006)
                OR EXISTS(SELECT 1 FROM chat_message msg WHERE msg.conversation_id=c.id AND msg.sender_id BETWEEN 2001 AND 2006)
                OR c.name LIKE 'chat-test-%'
                """, Long.class);
        for (long id : ids) {
            jdbc.update("DELETE FROM chat_message WHERE conversation_id=?", id);
            jdbc.update("DELETE FROM chat_member WHERE conversation_id=?", id);
            jdbc.update("DELETE FROM chat_conversation WHERE id=?", id);
        }
        jdbc.update("DELETE FROM notification WHERE user_id BETWEEN 2001 AND 2006");
        jdbc.update("DELETE FROM friendship WHERE user_id BETWEEN 2001 AND 2006 OR friend_id BETWEEN 2001 AND 2006");
    }

    long direct() { return Long.parseLong(conversations.openDirect(2001, 2002).id()); }
    long group(Long... users) { return Long.parseLong(conversations.createGroup(2001, "chat-test-group", List.of(users)).id()); }
    ChatMessage text(long user, long id, String content) { return messages.send(user, id, new SendChatMessage("TEXT", content, null)); }
    long id(ChatMessage message) { return Long.parseLong(message.id()); }
    String path(long id) { return "/api/chats/conversations/" + id; }
    String auth(long user) { return "Bearer " + tokens.issue(user); }
    ResultActions getAs(long user, String path) throws Exception { return mvc.perform(get(path).header("Authorization", auth(user))); }
    ResultActions postAs(long user, String path, String body) throws Exception { return mvc.perform(post(path).header("Authorization", auth(user)).contentType("application/json").content(body)); }
    ResultActions putAs(long user, String path, String body) throws Exception { return mvc.perform(put(path).header("Authorization", auth(user)).contentType("application/json").content(body)); }
    ResultActions deleteAs(long user, String path) throws Exception { return mvc.perform(delete(path).header("Authorization", auth(user))); }
    JsonNode data(ResultActions result) throws Exception { return json.readTree(result.andReturn().getResponse().getContentAsString()).path("data"); }
    <T> List<T> race(Callable<T> first, Callable<T> second) throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var a = executor.submit(() -> { if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout"); return first.call(); });
            var b = executor.submit(() -> { if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout"); return second.call(); });
            start.countDown();
            return List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        } finally { executor.shutdownNow(); }
    }
}
