package com.momentsync.chat;

import java.sql.Connection;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import static org.assertj.core.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

@SpringBootTest(properties = {"moment.auth.secret=test-only-fixed-secret-for-chat-direct-race", "moment.auth.issuer=moment-chat-direct-race-test"})
@AutoConfigureMockMvc
class ChatDirectConcurrencyIntegrationTest extends ChatIntegrationFixture {
    private static final String GATE = "moment_week2_chat_direct_insert_gate";
    private static final String TRIGGER = "chat_test_direct_insert_gate";

    @Test
    void disjointFriendPairsCanCreateDirectConversationsInTheSameUniqueIndexGap() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        try (var gate = dataSource.getConnection()) {
            assumeTrue(gate.getMetaData().getDatabaseProductName().equals("MySQL"), "MySQL unique-index gap-lock regression");
            assertThat(namedLock(gate, "GET_LOCK", 0)).isEqualTo(1);
            try {
                jdbc.execute("DROP TRIGGER IF EXISTS " + TRIGGER);
                // Test-only gate: both public calls must reach INSERT before either INSERT can continue.
                // In the original lookup-first code, both missing-key gap locks are already held here.
                jdbc.execute("""
                        CREATE TRIGGER chat_test_direct_insert_gate BEFORE INSERT ON chat_conversation
                        FOR EACH ROW BEGIN
                            DECLARE acquired INT;
                            IF NEW.type='DIRECT' AND NEW.direct_key IN ('2001:2002','2003:2004') THEN
                                SET acquired=GET_LOCK('moment_week2_chat_direct_insert_gate',15);
                                IF acquired<>1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='chat test gate timeout'; END IF;
                                SET acquired=RELEASE_LOCK('moment_week2_chat_direct_insert_gate');
                            END IF;
                        END
                        """);
                var first = executor.submit(() -> conversations.openDirect(2001, 2002));
                var second = executor.submit(() -> conversations.openDirect(2003, 2004));
                awaitBothInsertGates();
                assertThat(namedLock(gate, "RELEASE_LOCK", null)).isEqualTo(1);
                var firstConversation = first.get(10, TimeUnit.SECONDS);
                var secondConversation = second.get(10, TimeUnit.SECONDS);
                assertThat(firstConversation.id()).isNotEqualTo(secondConversation.id());
                assertThat(conversations.openDirect(2002, 2001).id()).isEqualTo(firstConversation.id());
                assertThat(conversations.openDirect(2004, 2003).id()).isEqualTo(secondConversation.id());
                assertThat(members.list(2001, Long.parseLong(firstConversation.id()))).extracting(member -> member.user().id())
                        .containsExactly("2001", "2002");
                assertThat(members.list(2003, Long.parseLong(secondConversation.id()))).extracting(member -> member.user().id())
                        .containsExactly("2003", "2004");
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM chat_conversation WHERE direct_key IN ('2001:2002','2003:2004')", Long.class))
                        .isEqualTo(2);
            } finally {
                try {
                    namedLock(gate, "RELEASE_LOCK", null);
                } finally {
                    executor.shutdownNow();
                    try {
                        assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
                    } finally {
                        jdbc.execute("DROP TRIGGER IF EXISTS " + TRIGGER);
                    }
                }
            }
        } finally { executor.shutdownNow(); }
    }

    private void awaitBothInsertGates() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            long waiting = jdbc.queryForList("SHOW PROCESSLIST").stream()
                    .filter(row -> "User lock".equals(row.get("State"))).count();
            if (waiting == 2) return;
            Thread.onSpinWait();
        }
        fail("both disjoint direct creates did not reach the test-only INSERT gate");
    }

    private int namedLock(Connection connection, String operation, Integer timeout) throws Exception {
        String sql = "SELECT " + operation + "(?" + (timeout == null ? "" : ",?") + ")";
        try (var statement = connection.prepareStatement(sql)) {
            statement.setString(1, GATE);
            if (timeout != null) statement.setInt(2, timeout);
            try (var result = statement.executeQuery()) {
                result.next();
                return result.getInt(1);
            }
        }
    }
}
