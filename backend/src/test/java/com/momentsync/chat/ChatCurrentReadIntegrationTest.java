package com.momentsync.chat;

import java.sql.Connection;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import com.momentsync.web.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

@SpringBootTest(properties = {"moment.auth.secret=test-only-fixed-secret-for-chat-current", "moment.auth.issuer=moment-chat-current-test"})
@AutoConfigureMockMvc
class ChatCurrentReadIntegrationTest extends ChatIntegrationFixture {
    @BeforeEach
    void mysqlOnly() throws Exception {
        try (var connection = dataSource.getConnection()) {
            assumeTrue(connection.getMetaData().getDatabaseProductName().equals("MySQL"), "MySQL REPEATABLE READ regression tests");
        }
    }

    @Test
    void blockedSendRechecksMembershipAfterCommittedKick() throws Exception {
        long group = group(2002L);
        int status = whileUserLocksHeld(() -> sendStatus(2002, group), blocker -> {
            execute(blocker, "SELECT id FROM chat_conversation WHERE id=" + group + " FOR UPDATE");
            execute(blocker, "DELETE FROM chat_member WHERE conversation_id=" + group + " AND user_id=2002");
        });
        assertThat(status).isEqualTo(403);
        assertThat(messages.history(2001, group, null, 20).items()).isEmpty();
    }

    @Test
    void blockedSendRechecksBilateralFriendshipAfterCommittedUnfriend() throws Exception {
        long direct = direct();
        int status = whileUserLocksHeld(() -> sendStatus(2001, direct), blocker ->
                execute(blocker, "DELETE FROM friendship WHERE (user_id=2001 AND friend_id=2002) OR (user_id=2002 AND friend_id=2001)"));
        assertThat(status).isEqualTo(403);
        assertThat(messages.history(2001, direct, null, 20).items()).isEmpty();
    }

    @Test
    void blockedInvitationCapturesNewlyCommittedMessageAsJoinFloor() throws Exception {
        long group = group(2002L);
        assertThat(whileUserLocksHeld(() -> {
            members.invite(2002, group, List.of(2003L));
            return 200;
        }, blocker -> {
            execute(blocker, "SELECT id FROM chat_conversation WHERE id=" + group + " FOR UPDATE");
            execute(blocker, "INSERT INTO chat_message(conversation_id,sender_id,message_type,content) VALUES(" + group + ",2001,'TEXT','committed before join')");
        })).isEqualTo(200);
        assertThat(messages.history(2003, group, null, 20).items()).isEmpty();
        assertThat(messages.unreadCount(2003)).isZero();
        assertThat(conversations.get(2003, group).lastMessage()).isNull();
        ChatMessage later = text(2001, group, "after join");
        assertThat(messages.history(2003, group, null, 20).items()).extracting(ChatMessage::id).containsExactly(later.id());
    }

    @Test
    void blockedSendRechecksAccountStateAfterDisable() throws Exception {
        long group = group(2002L);
        int status = whileUserLocksHeld(() -> sendStatus(2002, group), blocker ->
                execute(blocker, "UPDATE `user` SET status='DISABLED' WHERE id=2002"));
        assertThat(status).isEqualTo(401);
        assertThat(messages.history(2001, group, null, 20).items()).isEmpty();
    }

    @Test
    void trustedOuterTransactionWithOldSnapshotCannotUseRevokedMembershipOrFriendship() throws Exception {
        long group = group(2002L);
        long direct = direct();
        var tx = repeatableRead();
        var executor = Executors.newSingleThreadExecutor();
        try {
            tx.executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT COUNT(*) FROM chat_member", Long.class); // establish an old snapshot
                try {
                    executor.submit(() -> { members.kick(2001, group, 2002); social.unfriend(2001, 2002); }).get(10, TimeUnit.SECONDS);
                } catch (Exception error) { throw new IllegalStateException(error); }
                assertThat(sendStatus(2002, group)).isEqualTo(403);
                assertThat(sendStatus(2001, direct)).isEqualTo(403);
                status.setRollbackOnly();
            });
        } finally { executor.shutdownNow(); }
    }

    @Test
    void concurrentDirectCreatedAfterCallerSnapshotIsReusedAndVisibleToWriter() throws Exception {
        var executor = Executors.newSingleThreadExecutor();
        try {
            repeatableRead().executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT COUNT(*) FROM chat_conversation", Long.class);
                try {
                    String id = executor.submit(() -> conversations.openDirect(2002, 2001).id()).get(10, TimeUnit.SECONDS);
                    assertThat(conversations.openDirect(2001, 2002).id()).isEqualTo(id);
                } catch (Exception error) { throw new IllegalStateException(error); }
            });
        } finally { executor.shutdownNow(); }
    }

    @Test
    void markReadReturnsCurrentUnreadEvenWhenCallerAlreadyHasOlderSnapshot() throws Exception {
        long direct = direct();
        ChatMessage first = text(2001, direct, "read first");
        var executor = Executors.newSingleThreadExecutor();
        try {
            repeatableRead().executeWithoutResult(status -> {
                jdbc.queryForObject("SELECT COUNT(*) FROM chat_message", Long.class);
                try {
                    executor.submit(() -> text(2001, direct, "new unread after snapshot")).get(10, TimeUnit.SECONDS);
                } catch (Exception error) { throw new IllegalStateException(error); }
                assertThat(messages.markRead(2002, direct, id(first)).unreadCount()).isEqualTo(1);
            });
        } finally { executor.shutdownNow(); }
    }

    private int sendStatus(long sender, long conversation) {
        try { text(sender, conversation, "guarded message"); return 200; }
        catch (ApiException denied) { return denied.status(); }
    }

    private TransactionTemplate repeatableRead() {
        var tx = new TransactionTemplate(transactions);
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        return tx;
    }

    private int whileUserLocksHeld(Callable<Integer> operation, SqlMutation mutation) throws Exception {
        var executor = Executors.newSingleThreadExecutor();
        try (var blocker = dataSource.getConnection()) {
            blocker.setAutoCommit(false);
            execute(blocker, "SELECT id FROM `user` WHERE id IN (2001,2002) ORDER BY id FOR UPDATE");
            var worker = executor.submit(() -> repeatableRead().execute(status -> {
                // This deliberately starts the same older snapshot as ChatAccess metadata reads.
                jdbc.queryForObject("SELECT COUNT(*) FROM chat_member", Long.class);
                try {
                    int result = operation.call();
                    if (result != 200) status.setRollbackOnly();
                    return result;
                }
                catch (Exception error) { throw new IllegalStateException(error); }
            }));
            awaitBlockedUserRead();
            mutation.apply(blocker);
            blocker.commit();
            return worker.get(10, TimeUnit.SECONDS);
        } finally { executor.shutdownNow(); }
    }

    private void awaitBlockedUserRead() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            boolean blocked = jdbc.queryForList("SHOW PROCESSLIST").stream().anyMatch(row -> {
                Object sql = row.get("Info");
                return sql != null && sql.toString().startsWith("SELECT id FROM `user` WHERE id=") && sql.toString().endsWith("FOR UPDATE");
            });
            if (blocked) return;
            Thread.onSpinWait();
        }
        fail("guarded operation did not reach its blocked user lock");
    }

    private void execute(Connection connection, String sql) throws Exception {
        try (var statement = connection.createStatement()) { statement.execute(sql); }
    }

    @FunctionalInterface
    interface SqlMutation { void apply(Connection connection) throws Exception; }
}
