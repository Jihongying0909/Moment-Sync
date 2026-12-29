package com.momentsync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.sql.Connection;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.notification.*;
import com.momentsync.user.*;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {"moment.auth.secret=test-only-fixed-secret-for-relationships", "moment.auth.issuer=moment-relationships-test"})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
@Import(RelationshipNotificationIntegrationTest.EventsConfiguration.class)
class RelationshipNotificationIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired SocialService social;
    @Autowired UserRelationshipService relationships;
    @Autowired UserLocks locks;
    @Autowired NotificationService notifications;
    @Autowired PlatformTransactionManager transactions;
    @Autowired CommittedEvents events;
    @Autowired javax.sql.DataSource dataSource;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("RELATIONSHIP_TEST_DB_URL", "jdbc:h2:mem:relationships;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week2_test_* database for relationship tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("RELATIONSHIP_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("RELATIONSHIP_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void initialize() throws Exception {
        for (Path path : List.of(Path.of("../database/schema.sql"), Path.of("../database/seed.sql"))) {
            String sql = Files.readString(path).replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) {
                if (!statement.isBlank()) jdbc.execute(statement);
            }
        }
        cleanSocialRows();
        for (long id = 1001; id <= 1006; id++) {
            int updated = jdbc.update("""
                    UPDATE `user` SET username=?,password_hash=?,nickname=?,role='USER',status='ACTIVE',
                    avatar_url=NULL,bio=NULL,credential_version=0 WHERE id=?
                    """, "relationship-" + id, "unusable-test-password", "同学" + id, id);
            if (updated == 0) {
                jdbc.update("INSERT INTO `user`(id,username,password_hash,nickname,role,status) VALUES (?,?,?,?,'USER','ACTIVE')",
                        id, "relationship-" + id, "unusable-test-password", "同学" + id);
            }
        }
    }

    @Test
    void discoveryAndPendingDirection() throws Exception {
        jdbc.update("UPDATE `user` SET nickname='同名小光' WHERE id IN (1001,1002,1003)");
        getAs(1001, "/api/users/search?keyword=relationship-1002")
                .andExpect(jsonPath("$.data.items[0].id").value("1002"))
                .andExpect(jsonPath("$.data.items[0].exactAccount").value(true))
                .andExpect(jsonPath("$.data.items[0].username").doesNotExist());
        getAs(1001, "/api/users/search?keyword=同名小").andExpect(jsonPath("$.data.items.length()").value(2));
        getAs(1001, "/api/users/search?keyword=_").andExpect(jsonPath("$.data.items.length()").value(0));
        getAs(1001, "/api/users/search?keyword=relationship-100").andExpect(jsonPath("$.data.items.length()").value(5));
        social.request(1001,1002,"你好");
        getAs(1002, "/api/friends/requests?direction=incoming").andExpect(jsonPath("$.data.items[0].senderName").value("同名小光"));
        getAs(1001, "/api/users/1002/pending-request").andExpect(jsonPath("$.data").value("outgoing"));
        getAs(1002, "/api/users/1001/pending-request").andExpect(jsonPath("$.data").value("incoming"));
    }

    @Test
    void singleReadIsScopedAndIdempotent() throws Exception {
        follow(1001, 1002).andExpect(status().isOk());
        follow(1003, 1002).andExpect(status().isOk());
        var row = notifications.list(1002, NotificationCategory.RELATION, new PageRequest(1, 20)).items().get(0);
        String path = "/api/notifications/" + row.id() + "/read";
        mvc.perform(put(path).header("Authorization", auth(1001))).andExpect(jsonPath("$.data.updatedCount").value(0));
        mvc.perform(put(path).header("Authorization", auth(1002))).andExpect(jsonPath("$.data.updatedCount").value(1));
        mvc.perform(put(path).header("Authorization", auth(1002))).andExpect(jsonPath("$.data.updatedCount").value(0));
        // The standalone count endpoint uses REQUIRES_NEW and cannot see this test's uncommitted rows.
        mvc.perform(put(path).header("Authorization", auth(1002)))
                .andExpect(jsonPath("$.data.unreadCount").value(1));
        assertThat(notifications.list(1002, NotificationCategory.RELATION, new PageRequest(1, 20))
                .items().stream().filter(n -> !n.isRead()).count()).isEqualTo(1);
    }

    @Test
    void followsAreIdempotentPaginatedAndNotifyOnlyNewEdges() throws Exception {
        follow(1001, 1002).andExpect(status().isOk());
        follow(1001, 1002).andExpect(status().isOk());
        follow(1001, 1003).andExpect(status().isOk());
        assertThat(notifications.list(1002, NotificationCategory.RELATION, new PageRequest(1, 20)).total()).isEqualTo(1);
        getAs(1001, "/api/users/1001/following?page=1&pageSize=1").andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.items.length()").value(1)).andExpect(jsonPath("$.data.pageSize").value(1));
        getAs(1003, "/api/users/1002/followers").andExpect(jsonPath("$.data.items[0].id").value("1001"))
                .andExpect(jsonPath("$.data.items[0].followed").value(false));
        follow(1003, 1001).andExpect(status().isOk());
        getAs(1003, "/api/users/1002/followers").andExpect(jsonPath("$.data.items[0].followed").value(true));
        getAs(1002, "/api/users/1002/followers").andExpect(jsonPath("$.data.items[0].followed").value(false));
        mvc.perform(delete("/api/users/1002/follow").header("Authorization", auth(1001))).andExpect(status().isOk());
        mvc.perform(delete("/api/users/1002/follow").header("Authorization", auth(1001))).andExpect(status().isOk());
        assertThat(relationships.isFollowing(1001, 1002)).isFalse();
        follow(1001, 1002).andExpect(status().isOk());
        assertThat(notifications.list(1002, null, new PageRequest(1, 20)).total()).isEqualTo(2);
        follow(1001, 1001).andExpect(status().isBadRequest());
        follow(1001, -1).andExpect(status().isBadRequest());
        follow(1001, 999999).andExpect(status().isNotFound());
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=1003");
        follow(1001, 1003).andExpect(status().isNotFound());
        getAs(1001, "/api/users/1001/following").andExpect(jsonPath("$.data.total").value(1));
        getAs(1001, "/api/users/1001/following?pageSize=51").andExpect(status().isBadRequest());
        getAs(1001, "/api/users/0/followers").andExpect(status().isBadRequest());
    }

    @Test
    void recipientDecisionIsIdempotentAndOldAcceptanceCannotRefriend() throws Exception {
        long id = request(1001, 1002);
        requestAs(1001, "{\"receiverId\":\"1002\"}").andExpect(status().isConflict());
        requestAs(1002, "{\"receiverId\":\"1001\"}").andExpect(status().isConflict());
        decide(1001, id, "ACCEPT").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40301));
        decide(1003, id, "ACCEPT").andExpect(status().isForbidden());
        decide(1002, id, "ACCEPT").andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("ACCEPTED"));
        decide(1002, id, "ACCEPT").andExpect(status().isOk());
        assertThat(relationships.isFriend(1001, 1002)).isTrue();
        assertThat(relationships.isFriend(1002, 1001)).isTrue();
        assertThat(notifications.list(1001, null, new PageRequest(1, 20)).total()).isEqualTo(1);
        requestAs(1001, "{\"receiverId\":\"1002\"}").andExpect(status().isConflict());
        getAs(1001, "/api/friends").andExpect(jsonPath("$.data.items[0].id").value("1002"));
        getAs(1003, "/api/friends/requests").andExpect(jsonPath("$.data.total").value(0));
        getAs(1002, "/api/friends/requests?status=ACCEPTED&pageSize=1").andExpect(jsonPath("$.data.total").value(1));
        getAs(1001, "/api/friends/requests?direction=outgoing").andExpect(jsonPath("$.data.items[0].id").value(Long.toString(id)));
        mvc.perform(delete("/api/friends/1002").header("Authorization", auth(1001))).andExpect(status().isOk());
        mvc.perform(delete("/api/friends/1002").header("Authorization", auth(1001))).andExpect(status().isOk());
        decide(1002, id, "ACCEPT").andExpect(status().isOk());
        assertThat(relationships.isFriend(1001, 1002)).isFalse();
        assertThat(relationships.isFriend(1002, 1001)).isFalse();
        decide(1002, id, "REJECT").andExpect(status().isConflict());
        assertThat(notifications.list(1001, null, new PageRequest(1, 20)).total()).isEqualTo(1);
    }

    @Test
    void pendingPairConstraintRejectsReverseAndAllowsTerminalHistory() {
        long rejected = Long.parseLong(social.request(1001, 1002, "first").id());
        assertThatThrownBy(() -> social.request(1002, 1001, "reverse"))
                .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status()).isEqualTo(409));
        assertThatThrownBy(() -> jdbc.update("INSERT INTO friend_request(sender_id,receiver_id) VALUES (?,?)", 1002, 1001))
                .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
        social.decide(1002, rejected, "REJECT");
        long accepted = Long.parseLong(social.request(1002, 1001, "after rejection").id());
        social.decide(1001, accepted, "ACCEPT");
        social.unfriend(1001, 1002);
        long pending = Long.parseLong(social.request(1001, 1002, "after unfriend").id());
        assertThat(social.requests(1002, "incoming", "PENDING", new PageRequest(1, 20)).items())
                .extracting(FriendRequestResponse::id).containsExactly(Long.toString(pending));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friend_request WHERE sender_id BETWEEN 1001 AND 1006", Long.class)).isEqualTo(3);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friend_request WHERE id IN (?,?) AND pending_low IS NULL AND pending_high IS NULL", Long.class, rejected, accepted)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT pending_low FROM friend_request WHERE id=?", Long.class, pending)).isEqualTo(1001);
        assertThat(jdbc.queryForObject("SELECT pending_high FROM friend_request WHERE id=?", Long.class, pending)).isEqualTo(1002);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void approvingAnExistingPartialFriendshipRollsBackWithoutRepairOrNotification() {
        try {
            long id = Long.parseLong(social.request(1001, 1002, "first").id());
            jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES (?,?)", 1001, 1002);
            assertThatThrownBy(() -> social.decide(1002, id, "ACCEPT"))
                    .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status()).isEqualTo(409));
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friendship WHERE user_id=1001 AND friend_id=1002", Long.class)).isEqualTo(1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friendship WHERE user_id=1002 AND friend_id=1001", Long.class)).isZero();
            assertThat(social.requests(1002, "incoming", "PENDING", new PageRequest(1, 20)).total()).isEqualTo(1);
            assertThat(notifications.unreadCount(1001)).isZero();
            jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES (?,?)", 1002, 1001);
            assertThatThrownBy(() -> social.decide(1002, id, "ACCEPT"))
                    .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.status()).isEqualTo(409));
            assertThat(relationships.isFriend(1001, 1002)).isTrue();
            assertThat(social.requests(1002, "incoming", "PENDING", new PageRequest(1, 20)).total()).isEqualTo(1);
            assertThat(notifications.unreadCount(1001)).isZero();
        } finally {
            cleanSocialRows();
        }
    }

    @Test
    void rejectsInvalidScalarTypesEnumsAndBoundsWithoutCreatingRequests() throws Exception {
        for (String body : List.of("[]", "{}", "{\"receiverId\":1002}", "{\"receiverId\":true}",
                "{\"receiverId\":\"9223372036854775808\"}", "{\"receiverId\":\"1002\",\"message\":1}",
                "{\"receiverId\":\"1001\"}", "{\"receiverId\":\"1002\",\"message\":\"" + "中".repeat(201) + "\"}")) {
            requestAs(1001, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        long id = request(1001, 1002);
        for (String body : List.of("{}", "{\"action\":true}", "{\"action\":\"MAYBE\"}")) {
            mvc.perform(patch("/api/friends/requests/" + id).header("Authorization", auth(1002)).contentType("application/json").content(body))
                    .andExpect(status().isBadRequest());
        }
        decide(1002, id, "REJECT").andExpect(status().isOk());
        decide(1002, id, "REJECT").andExpect(status().isOk());
        decide(1002, id, "ACCEPT").andExpect(status().isConflict());
        assertThat(notifications.list(1001, null, new PageRequest(1, 20)).total()).isZero();
        getAs(1001, "/api/friends/requests?direction=other").andExpect(status().isBadRequest());
        getAs(1001, "/api/friends/requests?status=other").andExpect(status().isBadRequest());
        getAs(1001, "/api/friends?page=0").andExpect(status().isBadRequest());
        getAs(1001, "/api/notifications?category=other").andExpect(status().isBadRequest());
        getAs(1001, "/api/notifications?pageSize=51").andExpect(status().isBadRequest());
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=1003");
        requestAs(1001, "{\"receiverId\":\"1003\"}").andExpect(status().isNotFound());
    }

    @Test
    void canonicalBatchFlagsExcludeInactiveUnsupportedSelfAndOneWayFriendship() throws Exception {
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES(1001,1002),(1002,1001),(1001,1003),(1003,1001),(1001,1004),(1004,1001)");
        jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES(1001,1002),(1002,1001),(1001,1003),(1003,1001),(1001,1004),(1004,1001),(1001,1005)");
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=1003");
        jdbc.update("UPDATE `user` SET role='OTHER' WHERE id=1004");
        var flags = relationships.relationships(1001, List.of(1001L, 1002L, 1003L, 1004L, 1005L, 999999L));
        assertThat(flags.get(1002L)).isEqualTo(new Relationship(true, true, true));
        assertThat(relationships.isMutual(1001, 1002)).isTrue();
        for (long id : List.of(1001L, 1003L, 1004L, 1005L, 999999L)) assertThat(flags.get(id)).isEqualTo(new Relationship(false, false, false));
        assertThat(relationships.relationships(1003, List.of(1001L)).get(1001L).friend()).isFalse();
        assertThat(relationships.relationships(1001, List.of())).isEmpty();
        assertThatThrownBy(() -> relationships.relationships(1001, java.util.Collections.nCopies(101, 1002L))).isInstanceOf(ApiException.class);
        getAs(1001, "/api/users/1002/profile").andExpect(jsonPath("$.data.mutual").value(true)).andExpect(jsonPath("$.data.friend").value(true));
        getAs(1001, "/api/friends").andExpect(jsonPath("$.data.total").value(1));
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=1002");
        assertThat(relationships.isFollowing(1001, 1002)).isFalse();
        assertThat(relationships.isFriend(1001, 1002)).isFalse();
    }

    @Test
    void notificationListsReadProductionV2ReactionAndConstrainEveryQueryToOwner() throws Exception {
        getAs(2, "/api/notifications?category=INTERACTION").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].type").value("REACTION"))
                .andExpect(jsonPath("$.data.items[0].category").value("INTERACTION"))
                .andExpect(jsonPath("$.data.items[0].actor.id").value("3"))
                .andExpect(jsonPath("$.data.items[0].targetId").value("1"));
        notifications.send(command(1001, 1002L, NotificationType.COMMENT));
        notifications.send(command(1001, 1002L, NotificationType.FRIEND_REQUEST));
        notifications.send(command(1003, null, NotificationType.REPORT_RESOLVED));
        getAs(1001, "/api/notifications?category=RELATION&pageSize=1").andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].type").value("FRIEND_REQUEST"));
        getAs(1001, "/api/notifications").andExpect(jsonPath("$.data.total").value(2));
        mvc.perform(put("/api/notifications/read-all").header("Authorization", auth(1001)))
                .andExpect(jsonPath("$.data.updatedCount").value(2)).andExpect(jsonPath("$.data.unreadCount").value(0));
        assertThat(notifications.list(1003, null, new PageRequest(1, 20)).items().get(0).isRead()).isFalse();
        notifications.send(command(1001, 1001L, NotificationType.FOLLOW));
        assertThat(notifications.list(1001, null, new PageRequest(1, 20)).total()).isEqualTo(2);
    }

    @Test
    void capsuleTabFiltersUnlocksWithoutChangingExistingSystemNotifications() throws Exception {
        notifications.send(new NotificationCommand(1001, null, NotificationType.CAPSULE_UNLOCKED, "CAPSULE", 42L, "胶囊已开启"));
        notifications.send(command(1001, null, NotificationType.REPORT_RESOLVED));
        notifications.send(new NotificationCommand(1002, null, NotificationType.CAPSULE_UNLOCKED, "CAPSULE", 43L, "另一位用户的胶囊"));

        getAs(1001, "/api/notifications?category=CAPSULE&pageSize=1").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].category").value("SYSTEM"))
                .andExpect(jsonPath("$.data.items[0].type").value("CAPSULE_UNLOCKED"))
                .andExpect(jsonPath("$.data.items[0].targetType").value("CAPSULE"))
                .andExpect(jsonPath("$.data.items[0].targetId").value("42"));
        getAs(1001, "/api/notifications?category=SYSTEM").andExpect(jsonPath("$.data.total").value(2));
        getAs(1001, "/api/notifications").andExpect(jsonPath("$.data.total").value(2));
    }

    @Test
    void notificationValidationRejectsInvalidTargetsActorsContentAndDisabledReceivers() {
        for (NotificationCommand command : List.of(new NotificationCommand(1001, 0L, NotificationType.FOLLOW, null, null, "body"),
                new NotificationCommand(1001, 999999L, NotificationType.FOLLOW, null, null, "body"),
                new NotificationCommand(1001, 1002L, NotificationType.FOLLOW, "USER", null, "body"),
                new NotificationCommand(1001, 1002L, NotificationType.FOLLOW, "SQL", 1L, "body"),
                new NotificationCommand(1001, 1002L, NotificationType.FOLLOW, "USER", -1L, "body"),
                new NotificationCommand(1001, 1002L, NotificationType.FOLLOW, null, null, "中".repeat(301)),
                new NotificationCommand(1001, 1002L, NotificationType.FOLLOW, null, null, " "))) {
            assertThatThrownBy(() -> notifications.send(command)).isInstanceOf(ApiException.class);
        }
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=1003");
        assertThatThrownBy(() -> notifications.send(command(1003, null, NotificationType.CAPSULE_UNLOCKED))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> notifications.send(command(999999, null, NotificationType.CAPSULE_UNLOCKED))).isInstanceOf(ApiException.class);
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void disjointNewFollowsCanInsertIntoTheSameIndexGap() throws Exception {
        try {
            disjointInserts("user_follow", "NEW.follower_id IN (1001,1003) AND NEW.followee_id IN (1002,1004)",
                    () -> social.follow(1001, 1002), () -> social.follow(1003, 1004));
            assertThat(relationships.isFollowing(1001, 1002)).isTrue();
            assertThat(relationships.isFollowing(1003, 1004)).isTrue();
            assertThat(notifications.unreadCount(1002)).isEqualTo(1);
            assertThat(notifications.unreadCount(1004)).isEqualTo(1);
        } finally {
            cleanSocialRows();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void disjointNewRequestsCanInsertIntoTheSameIndexGap() throws Exception {
        try {
            padFriendshipIndex();
            disjointInserts("friend_request", "NEW.sender_id IN (1001,1003) AND NEW.receiver_id IN (1002,1004)",
                    () -> social.request(1001, 1002, "first"), () -> social.request(1003, 1004, "second"));
            assertThat(social.requests(1002, "incoming", "PENDING", new PageRequest(1, 20)).total()).isEqualTo(1);
            assertThat(social.requests(1004, "incoming", "PENDING", new PageRequest(1, 20)).total()).isEqualTo(1);
            assertThat(notifications.unreadCount(1002)).isEqualTo(1);
            assertThat(notifications.unreadCount(1004)).isEqualTo(1);
        } finally {
            cleanSocialRows();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void disjointApprovalsCanInsertIntoTheSameIndexGap() throws Exception {
        try {
            padFriendshipIndex();
            long first = Long.parseLong(social.request(1001, 1002, "first").id());
            long second = Long.parseLong(social.request(1003, 1004, "second").id());
            disjointInserts("friendship", "NEW.user_id IN (1001,1002,1003,1004) AND NEW.friend_id IN (1001,1002,1003,1004)",
                    () -> social.decide(1002, first, "ACCEPT"), () -> social.decide(1004, second, "ACCEPT"));
            assertThat(relationships.isFriend(1001, 1002)).isTrue();
            assertThat(relationships.isFriend(1003, 1004)).isTrue();
            assertThat(notifications.unreadCount(1001)).isEqualTo(1);
            assertThat(notifications.unreadCount(1003)).isEqualTo(1);
        } finally {
            cleanSocialRows();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentCrossRequestsSerializeAndConcurrentApprovalsNotifyOnce() throws Exception {
        try {
            assertThat(race(() -> requestAs(1001, "{\"receiverId\":\"1002\"}").andReturn().getResponse().getStatus(),
                    () -> requestAs(1002, "{\"receiverId\":\"1001\"}").andReturn().getResponse().getStatus()))
                    .containsExactlyInAnyOrder(200, 409);
            long id = jdbc.queryForObject("SELECT id FROM friend_request WHERE sender_id BETWEEN 1001 AND 1006", Long.class);
            long receiver = jdbc.queryForObject("SELECT receiver_id FROM friend_request WHERE id=?", Long.class, id);
            assertThat(race(() -> decide(receiver, id, "ACCEPT").andReturn().getResponse().getStatus(),
                    () -> decide(receiver, id, "ACCEPT").andReturn().getResponse().getStatus())).containsExactly(200, 200);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friendship WHERE user_id BETWEEN 1001 AND 1006", Long.class)).isEqualTo(2);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE user_id BETWEEN 1001 AND 1006 AND type='FRIEND_ACCEPTED'", Long.class)).isEqualTo(1);
            assertThat(race(() -> { social.unfriend(1001, 1002); return 200; },
                    () -> decide(receiver, id, "ACCEPT").andReturn().getResponse().getStatus())).containsExactly(200, 200);
            assertThat(relationships.isFriend(1001, 1002)).isFalse();
            assertThat(relationships.isFriend(1002, 1001)).isFalse();
        } finally { cleanSocialRows(); }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentApproveAndDeleteAlwaysLeaveSymmetricFriendship() throws Exception {
        try {
            long id = request(1001, 1002);
            assertThat(race(() -> decide(1002, id, "ACCEPT").andReturn().getResponse().getStatus(),
                    () -> { social.unfriend(1001, 1002); return 200; })).containsExactly(200, 200);
            long count = jdbc.queryForObject("SELECT COUNT(*) FROM friendship WHERE user_id BETWEEN 1001 AND 1006", Long.class);
            assertThat(count).isIn(0L, 2L);
            assertThat(relationships.isFriend(1001, 1002)).isEqualTo(relationships.isFriend(1002, 1001));
        } finally { cleanSocialRows(); }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void notificationFailureRollsBackFriendshipAndRequestStatusTogether() throws Exception {
        long id = request(1001, 1002);
        jdbc.execute("ALTER TABLE notification ADD CONSTRAINT test_accept_notification_failure CHECK (type <> 'FRIEND_ACCEPTED')");
        try {
            decide(1002, id, "ACCEPT").andExpect(status().isInternalServerError());
            assertThat(relationships.isFriend(1001, 1002)).isFalse();
            getAs(1002, "/api/friends/requests?status=PENDING").andExpect(jsonPath("$.data.total").value(1));
            assertThat(notifications.unreadCount(1001)).isZero();
        } finally {
            jdbc.execute("ALTER TABLE notification DROP CONSTRAINT test_accept_notification_failure");
            cleanSocialRows();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void eventsPublishAfterCommitWithFreshUnreadCountAndNeverAfterRollback() throws Exception {
        events.received.clear();
        var transaction = new TransactionTemplate(transactions);
        try {
            transaction.executeWithoutResult(status -> {
                notifications.send(command(1001, null, NotificationType.CAPSULE_UNLOCKED));
                assertThat(events.received).isEmpty();
                status.setRollbackOnly();
            });
            assertThat(events.received).isEmpty();
            assertThat(notifications.unreadCount(1001)).isZero();
            transaction.executeWithoutResult(status -> notifications.send(command(1001, null, NotificationType.CAPSULE_UNLOCKED)));
            assertThat(events.received).containsExactly(new CommittedCount(1001, 1));
            getAs(1001, "/api/notifications/unread-count").andExpect(jsonPath("$.data.count").value(1));
            mvc.perform(put("/api/notifications/read-all").header("Authorization", auth(1001))).andExpect(jsonPath("$.data.updatedCount").value(1));
            assertThat(events.received).containsExactly(new CommittedCount(1001, 1), new CommittedCount(1001, 0));
        } finally { cleanSocialRows(); }
    }

    @Test
    void readAllMarksMultipleBatchesAndLeavesOtherRecipientsAlone() {
        var rows = new java.util.ArrayList<Object[]>();
        for (int i = 0; i < 501; i++) rows.add(new Object[]{1001, "notice-" + i});
        rows.add(new Object[]{1002, "other"});
        jdbc.batchUpdate("INSERT INTO notification(user_id,type,content) VALUES(?,'CAPSULE_UNLOCKED',?)", rows);
        var read = notifications.readAll(1001);
        assertThat(read.updatedCount()).isEqualTo(501);
        assertThat(read.unreadCount()).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE user_id=1002 AND is_read=0", Long.class)).isOne();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void readAllPreservesLateCommitWithAnEarlierId() throws Exception {
        var executor = Executors.newSingleThreadExecutor();
        try (var blocker = dataSource.getConnection(); var writer = dataSource.getConnection()) {
            notifications.send(command(1001, null, NotificationType.CAPSULE_UNLOCKED));
            long firstId = jdbc.queryForObject("SELECT id FROM notification WHERE user_id=1001", Long.class);
            writer.setAutoCommit(false);
            try (var insert = writer.prepareStatement("INSERT INTO notification(user_id,type,content) VALUES(1001,'CAPSULE_UNLOCKED','late commit')")) {
                insert.executeUpdate();
            }
            notifications.send(command(1001, null, NotificationType.CAPSULE_UNLOCKED));
            notifications.send(command(1002, null, NotificationType.CAPSULE_UNLOCKED));
            blocker.setAutoCommit(false);
            try (var statement = blocker.prepareStatement("SELECT id FROM notification WHERE id=? FOR UPDATE")) {
                statement.setLong(1, firstId);
                statement.executeQuery().close();
            }
            var reader = executor.submit(() -> notifications.readAll(1001));
            // Observe the real database statement blocked on our row lock: the initial read has completed.
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            boolean blocked = false;
            boolean mysql = blocker.getMetaData().getDatabaseProductName().equals("MySQL");
            while (System.nanoTime() < deadline) {
                if (mysql) {
                    blocked = jdbc.queryForList("SHOW PROCESSLIST").stream().anyMatch(row -> {
                        Object sql = row.get("Info");
                        return sql != null && sql.toString().startsWith("UPDATE notification SET is_read=1");
                    });
                } else {
                    blocked = jdbc.queryForObject("SELECT COUNT(*) FROM INFORMATION_SCHEMA.SESSIONS WHERE EXECUTING_STATEMENT LIKE 'UPDATE notification SET is_read=1%' AND SESSION_STATE='BLOCKED'", Long.class) > 0;
                }
                if (blocked) break;
                Thread.onSpinWait();
            }
            assertThat(blocked).as("read-all reached its bounded UPDATE while holding the original row").isTrue();
            writer.commit();
            blocker.commit();
            var summary = reader.get(10, TimeUnit.SECONDS);
            assertThat(summary.updatedCount()).isEqualTo(2);
            assertThat(summary.unreadCount()).isEqualTo(1);
            assertThat(notifications.unreadCount(1001)).isEqualTo(1);
            assertThat(notifications.list(1001, null, new PageRequest(1, 20)).items().stream().filter(item -> !item.isRead()).count()).isEqualTo(1);
            assertThat(jdbc.queryForList("SELECT content FROM notification WHERE user_id=1001 AND is_read=0", String.class))
                    .containsExactly("late commit");
            assertThat(notifications.unreadCount(1002)).isOne();
            assertThat(notifications.readAll(1001).updatedCount()).isOne();
            assertThat(notifications.readAll(1001).updatedCount()).isZero();
        } finally {
            executor.shutdownNow();
            cleanSocialRows();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void locksRequireTransactionAndRejectUnboundedIds() {
        assertThatThrownBy(() -> locks.lockPair(1001, 1002)).isInstanceOf(org.springframework.transaction.IllegalTransactionStateException.class);
        var transaction = new TransactionTemplate(transactions);
        transaction.executeWithoutResult(status -> {
            assertThatThrownBy(() -> locks.lockUsers(java.util.Collections.nCopies(101, 1001L))).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> locks.lockPair(0, 1002)).isInstanceOf(ApiException.class);
            locks.lockUsers(List.of(1002L, 1001L, 1001L));
            status.setRollbackOnly();
        });
    }

    private void padFriendshipIndex() {
        // Keep the tiny seed from choosing a whole-index scan that serializes unrelated reads.
        // Only owned fixture users are referenced; target pairs still share the gap below friend 1005.
        for (long from = 1001; from <= 1006; from++) {
            for (long friend = 1005; friend <= 1006; friend++) {
                if (from != friend) jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES (?,?)", from, friend);
            }
        }
    }

    private void disjointInserts(String table, String condition, Runnable first, Runnable second) throws Exception {
        String gateName = "moment_week2_social_" + table + "_gate";
        String trigger = "social_test_" + table + "_insert_gate";
        var executor = Executors.newFixedThreadPool(2);
        try (var gate = dataSource.getConnection()) {
            assumeTrue(gate.getMetaData().getDatabaseProductName().equals("MySQL"), "MySQL absent-key gap-lock regression");
            assertThat(namedLock(gate, gateName, "GET_LOCK", 0)).isEqualTo(1);
            try {
                jdbc.execute("DROP TRIGGER IF EXISTS " + trigger);
                // Test-only names and predicates: both public calls finish their reads before INSERT can continue.
                jdbc.execute("CREATE TRIGGER " + trigger + " BEFORE INSERT ON " + table + " FOR EACH ROW BEGIN "
                        + "DECLARE acquired INT; IF " + condition + " THEN SET acquired=GET_LOCK('" + gateName + "',15); "
                        + "IF acquired<>1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='social test gate timeout'; END IF; "
                        + "SET acquired=RELEASE_LOCK('" + gateName + "'); END IF; END");
                var a = executor.submit(first);
                var b = executor.submit(second);
                awaitBothInsertGates(table);
                assertThat(namedLock(gate, gateName, "RELEASE_LOCK", null)).isEqualTo(1);
                a.get(10, TimeUnit.SECONDS);
                b.get(10, TimeUnit.SECONDS);
            } finally {
                try {
                    namedLock(gate, gateName, "RELEASE_LOCK", null);
                } finally {
                    executor.shutdownNow();
                    try {
                        assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
                    } finally {
                        jdbc.execute("DROP TRIGGER IF EXISTS " + trigger);
                    }
                }
            }
        } finally {
            executor.shutdownNow();
        }
    }

    private void awaitBothInsertGates(String table) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            long waiting = jdbc.queryForList("SHOW PROCESSLIST").stream()
                    .filter(row -> "User lock".equals(row.get("State")) && row.get("Info") != null
                            && row.get("Info").toString().contains(table)).count();
            if (waiting == 2) return;
            Thread.onSpinWait();
        }
        throw new AssertionError("both disjoint " + table + " writes did not reach the test-only INSERT gate");
    }

    private int namedLock(Connection connection, String name, String operation, Integer timeout) throws Exception {
        String sql = "SELECT " + operation + "(?" + (timeout == null ? "" : ",?") + ")";
        try (var statement = connection.prepareStatement(sql)) {
            statement.setString(1, name);
            if (timeout != null) statement.setInt(2, timeout);
            try (var result = statement.executeQuery()) {
                result.next();
                return result.getInt(1);
            }
        }
    }

    private List<Integer> race(Callable<Integer> first, Callable<Integer> second) throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var a = executor.submit(() -> { if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout"); return first.call(); });
            var b = executor.submit(() -> { if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout"); return second.call(); });
            start.countDown();
            return List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        } finally { executor.shutdownNow(); }
    }
    private void cleanSocialRows() {
        jdbc.update("DELETE FROM notification WHERE user_id BETWEEN 1001 AND 1006");
        jdbc.update("DELETE FROM user_follow WHERE follower_id BETWEEN 1001 AND 1006 OR followee_id BETWEEN 1001 AND 1006");
        jdbc.update("DELETE FROM friendship WHERE user_id BETWEEN 1001 AND 1006 OR friend_id BETWEEN 1001 AND 1006");
        jdbc.update("DELETE FROM friend_request WHERE sender_id BETWEEN 1001 AND 1006 OR receiver_id BETWEEN 1001 AND 1006");
    }
    private NotificationCommand command(long receiver, Long actor, NotificationType type) { return new NotificationCommand(receiver, actor, type, null, null, "通知正文"); }
    private String auth(long user) { return "Bearer " + tokens.issue(user); }
    private ResultActions follow(long from, long to) throws Exception { return mvc.perform(post("/api/users/" + to + "/follow").header("Authorization", auth(from))); }
    @Test
    void ambiguousApprovalLeavesTheRequestPending() throws Exception {
        long id = request(1001, 1002);
        long count = notifications.unreadCount(1001);
        for (String body : List.of("{\"action\":\"REJECT\",\"action\":\"ACCEPT\"}", "{\"action\":\"ACCEPT\",\"action\":\"REJECT\"}")) {
            mvc.perform(patch("/api/friends/requests/" + id).header("Authorization", auth(1002)).contentType("application/json").content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        getAs(1002, "/api/friends/requests?status=PENDING").andExpect(jsonPath("$.data.total").value(1));
        getAs(1001, "/api/friends").andExpect(jsonPath("$.data.total").value(0));
        assertThat(notifications.unreadCount(1001)).isEqualTo(count);
    }

    private ResultActions requestAs(long from, String body) throws Exception { return mvc.perform(post("/api/friends/requests").header("Authorization", auth(from)).contentType("application/json").content(body)); }
    private long request(long from, long to) throws Exception { return data(requestAs(from, "{\"receiverId\":\"" + to + "\",\"message\":\"一起学习\"}").andExpect(status().isOk())).path("id").asLong(); }
    private ResultActions decide(long user, long id, String action) throws Exception { return mvc.perform(patch("/api/friends/requests/" + id).header("Authorization", auth(user)).contentType("application/json").content("{\"action\":\"" + action + "\"}")); }
    private ResultActions getAs(long user, String path) throws Exception { return mvc.perform(get(path).header("Authorization", auth(user))); }
    private JsonNode data(ResultActions result) throws Exception { return json.readTree(result.andReturn().getResponse().getContentAsString()).path("data"); }

    record CommittedCount(long userId, long unreadCount) {}
    static class CommittedEvents {
        private final NotificationService notifications;
        final List<CommittedCount> received = new CopyOnWriteArrayList<>();
        CommittedEvents(NotificationService notifications) { this.notifications = notifications; }
        @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
        public void changed(NotificationChanged event) { received.add(new CommittedCount(event.userId(), notifications.unreadCount(event.userId()))); }
    }
    @TestConfiguration
    static class EventsConfiguration {
        @Bean CommittedEvents committedEvents(NotificationService notifications) { return new CommittedEvents(notifications); }
    }
}
