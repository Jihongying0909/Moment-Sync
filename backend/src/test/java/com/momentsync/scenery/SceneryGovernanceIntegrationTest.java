package com.momentsync.scenery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.notification.NotificationService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest(properties = {"moment.auth.secret=test-only-scenery-governance-at-least-32-bytes",
        "app.scenery.bloom-cron=-"})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SceneryGovernanceIntegrationTest {
    private static final Clock DECEMBER = Clock.fixed(Instant.parse("2026-11-30T16:00:00Z"), ZoneId.of("Asia/Shanghai"));
    private static final String SPOTS = "/api/admin/scenery/spots";
    private static final String CARDS = "/api/admin/scenery/postcards";
    private static final String FORM = """
            {"name":"测试花园","campus":"LIHU","category":"FLORA","mapX":35.75,"mapY":0,
             "bloomMonths":[3,4],"photoTip":"在桥上拍","coverUrl":"","status":"ACTIVE"}
            """;

    @Autowired MockMvc mvc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired JdbcClient client;
    @Autowired NotificationService notifications;
    @Autowired PlatformTransactionManager transactions;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("SCENERY_TEST_DB_URL",
                "jdbc:h2:mem:w3governance;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week3_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week3_test_* database");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("SCENERY_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("SCENERY_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void initialize() throws Exception {
        for (String file : List.of("schema.sql", "seed.sql")) {
            String sql = Files.readString(Path.of("../database", file))
                    .replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        }
    }

    @Test
    @Transactional
    void adminCanFilterEditAndDeleteWithAuditTrail() throws Exception {
        var spot = call(post(SPOTS).content(FORM), 1, 200);
        assertThat(spot.path("id").isTextual()).isTrue();
        String id = spot.get("id").asText();
        var page = call(get(SPOTS).param("keyword", "花园").param("campus", "LIHU")
                .param("category", "FLORA").param("pageSize", "1"), 1, 200);
        assertThat(page.at("/items/0/id").asText()).isEqualTo(id);
        var second = call(get(SPOTS).param("keyword", "SZU-YH-0").param("page", "2")
                .param("pageSize", "1"), 1, 200);
        assertThat(second.path("total").asInt()).isEqualTo(9);
        assertThat(second.at("/items/0/code").asText()).isEqualTo("SZU-YH-02");
        var edited = call(put(SPOTS + "/" + id).content(FORM.replace("测试花园", "改名花园")), 1, 200);
        assertThat(edited.get("code")).isEqualTo(spot.get("code"));
        assertThat(edited.get("name").asText()).isEqualTo("改名花园");
        call(post(SPOTS).content(edited.toString()), 1, 409);
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES(2,?)", id);
        call(delete(SPOTS + "/" + id), 1, 200);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE spot_id=?", Integer.class, id)).isZero();
        call(delete(SPOTS + "/" + id), 1, 404);
        assertThat(jdbc.queryForList("""
                SELECT action FROM admin_audit_log WHERE target_type='SCENERY_SPOT'
                AND target_id=? AND admin_id=1 ORDER BY id
                """, String.class, id)).containsExactly("SCENERY_SPOT_CREATE", "SCENERY_SPOT_UPDATE", "SCENERY_SPOT_DELETE");
    }

    @Test
    @Transactional
    void rejectsNonAdminsAndInvalidFields() throws Exception {
        call(get(SPOTS), 2, 403);
        call(post(SPOTS).content(FORM), 2, 403);
        call(put(SPOTS + "/1").content(FORM), 2, 403);
        call(delete(SPOTS + "/1"), 2, 403);
        for (String input : List.of(FORM.replace("35.75", "101"), FORM.replace("35.75", "1e309"),
                FORM.replace("[3,4]", "[3,3]"),
                FORM.replace("[3,4]", "[0]"), FORM.replace("LIHU", "UNKNOWN"), FORM.replace("ACTIVE", "DISABLED"))) {
            call(post(SPOTS).content(input), 1, 400);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"35.75,\"mapX\":22", "100.000000000000001", "-1e-400", "1.00000000000000001"})
    @Transactional
    void rejectsAmbiguousOrInexactCoordinatesBeforeWriting(String coordinate) throws Exception {
        var input = FORM.replace("35.75", coordinate);
        var before = jdbc.queryForList("SELECT id,name,map_x FROM scenery_spot ORDER BY id");
        int auditCount = jdbc.queryForObject("SELECT COUNT(*) FROM admin_audit_log", Integer.class);
        call(post(SPOTS).content(input), 1, 400);
        call(put(SPOTS + "/1").content(input), 1, 400);
        assertThat(jdbc.queryForList("SELECT id,name,map_x FROM scenery_spot ORDER BY id")).isEqualTo(before);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM admin_audit_log", Integer.class)).isEqualTo(auditCount);
    }

    @Test
    @Transactional
    void acceptsExactCoordinateBoundariesAndTrailingZeros() throws Exception {
        var saved = call(post(SPOTS).content(FORM.replace("35.75", "3.57500e1")), 1, 200);
        assertThat(saved.path("mapX").decimalValue()).isEqualByComparingTo("35.75");
        var edited = call(put(SPOTS + "/" + saved.path("id").asText()).content(FORM.replace("35.75", "100.00")), 1, 200);
        assertThat(edited.path("mapX").decimalValue()).isEqualByComparingTo("100");
        assertThat(edited.path("mapY").decimalValue()).isZero();
    }

    @Test
    void rejectsRepeatedSceneryFiltersAndPagination() throws Exception {
        call(get(SPOTS).param("pageSize", "2", "-1"), 1, 400);
        call(get(SPOTS).param("page", "1", "1"), 1, 400);
        call(get(SPOTS).param("keyword", "花", "树"), 1, 400);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "INSERT INTO scenery_stamp(user_id,spot_id) VALUES(2,1)",
            "INSERT INTO scenery_postcard(user_id,spot_id,image_url) VALUES(2,1,'photo.jpg')",
            "INSERT INTO post(user_id,title,content,scenery_spot_id) VALUES(2,'风景','今天的校园',1)"
    })
    @Transactional
    void referencedSpotCannotBeDeleted(String reference) throws Exception {
        jdbc.update(reference);
        call(delete(SPOTS + "/1"), 1, 409);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_spot WHERE id=1", Integer.class)).isOne();
    }

    @Test
    @Transactional
    void databasePreventsOrphanedPostcardsAndRemovesWishesWithTheirSpot() throws Exception {
        long spot = call(post(SPOTS).content(FORM), 1, 200).get("id").asLong();
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES(2,?)", spot);
        String saveCard = "INSERT INTO scenery_postcard(user_id,spot_id,image_url) VALUES(2,?,'photo.jpg')";
        jdbc.update(saveCard, spot);

        String deleteSpot = "DELETE FROM scenery_spot WHERE id=?";
        assertThatThrownBy(() -> jdbc.update(deleteSpot, spot)).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("DELETE FROM scenery_postcard WHERE spot_id=?", spot);
        assertThat(jdbc.update(deleteSpot, spot)).isOne();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE spot_id=?", Integer.class, spot))
                .isZero();
        assertThatThrownBy(() -> jdbc.update(saveCard, spot)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @Transactional
    void adminListsApprovesAndOfflinesPostcardsWithAudit() throws Exception {
        jdbc.update("INSERT INTO scenery_postcard(user_id,spot_id,image_url,visibility,status) "
                + "VALUES(2,3,'/pending.jpg','PUBLIC','PENDING'),(3,3,'/approved.jpg','PUBLIC','APPROVED')");
        long pending = jdbc.queryForObject(
                "SELECT id FROM scenery_postcard WHERE image_url='/pending.jpg'", Long.class);
        long approved = jdbc.queryForObject(
                "SELECT id FROM scenery_postcard WHERE image_url='/approved.jpg'", Long.class);

        var page = call(get(CARDS).param("status", "PENDING"), 1, 200);
        assertThat(page.get("total").asInt()).isOne();
        assertThat(page.at("/items/0/id").asText()).isEqualTo(Long.toString(pending));
        assertThat(page.at("/items/0/authorNickname").asText()).isNotBlank();
        assertThat(page.at("/items/0/spotName").asText()).isNotBlank();
        assertThat(page.at("/items/0/status").asText()).isEqualTo("PENDING");

        var before = call(get("/api/scenery/spots/3/feed?scope=postcards"), 3, 200);
        assertThat(before.get("items").findValuesAsText("id")).doesNotContain(Long.toString(pending));
        assertThat(before.get("items").findValuesAsText("id")).contains(Long.toString(approved));

        var reviewed = call(patch(CARDS + "/" + pending + "/status")
                .content("{\"status\":\"APPROVED\"}"), 1, 200);
        assertThat(reviewed.get("status").asText()).isEqualTo("APPROVED");
        var visible = call(get("/api/scenery/spots/3/feed?scope=postcards"), 1, 200);
        assertThat(visible.get("items").findValuesAsText("id")).contains(Long.toString(pending));

        call(patch(CARDS + "/" + pending + "/status").content("{\"status\":\"OFFLINE\"}"), 1, 200);
        var hidden = call(get("/api/scenery/spots/3/feed?scope=postcards"), 1, 200);
        assertThat(hidden.get("items").findValuesAsText("id")).doesNotContain(Long.toString(pending));
        var mine = call(get("/api/scenery/postcards/mine"), 2, 200);
        assertThat(mine.get("items").findValuesAsText("id")).contains(Long.toString(pending));
        assertThat(call(get(CARDS).param("status", "OFFLINE"), 1, 200)
                .get("items").findValuesAsText("id")).contains(Long.toString(pending));
        assertThat(jdbc.queryForList("""
                SELECT action FROM admin_audit_log WHERE target_type='SCENERY_POSTCARD'
                AND target_id=? AND admin_id=1 ORDER BY id
                """, String.class, Long.toString(pending)))
                .containsExactly("SCENERY_POSTCARD_APPROVE", "SCENERY_POSTCARD_OFFLINE");
    }

    @Test
    @Transactional
    void rejectsInvalidPostcardReviewRequests() throws Exception {
        call(get(CARDS), 2, 403);
        call(get(CARDS).param("status", "BOGUS"), 1, 400);
        call(get(CARDS).param("status", "PENDING", "APPROVED"), 1, 400);
        call(patch(CARDS + "/1/status").content("{\"status\":\"PENDING\"}"), 1, 400);
        call(patch(CARDS + "/999999/status").content("{\"status\":\"APPROVED\"}"), 1, 404);
    }

    @Test
    void aDatabaseReferenceConflictRollsBackDeletionAndItsWishCleanup() throws Exception {
        var spot = call(post(SPOTS).content(FORM), 1, 200);
        long id = spot.get("id").asLong();
        // A test-only referencing table isolates the FK path from the service's three known prechecks.
        jdbc.execute("CREATE TABLE scenery_test_reference(spot_id BIGINT PRIMARY KEY, "
                + "FOREIGN KEY(spot_id) REFERENCES scenery_spot(id))");
        try {
            jdbc.update("INSERT INTO scenery_test_reference VALUES(?)", id);
            jdbc.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES(2,?)", id);
            call(delete(SPOTS + "/" + id), 1, 409);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE spot_id=?", Integer.class, id)).isOne();
            assertThat(jdbc.queryForList("SELECT action FROM admin_audit_log WHERE target_type='SCENERY_SPOT' "
                    + "AND target_id=? ORDER BY id", String.class, id)).containsExactly("SCENERY_SPOT_CREATE");
        } finally {
            jdbc.execute("DROP TABLE scenery_test_reference");
            call(delete(SPOTS + "/" + id), 1, 200);
        }
    }

    @Test
    void failedWishIsRetriedWithoutBlockingLaterRecipients() {
        var unavailable = mock(NotificationService.class);
        doThrow(new IllegalStateException("发送失败"))
                .doAnswer(call -> {
                    notifications.send(call.getArgument(0));
                    return null;
                }).when(unavailable).send(any());
        var notifier = new SceneryBloomNotifier(client, DECEMBER, unavailable, transactions);
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id,target_month) VALUES(2,2,12),(3,2,12)");
        try {
            notifier.notifyDue();
            assertThat(jdbc.queryForList("SELECT user_id FROM scenery_wish WHERE spot_id=2 AND notified=1",
                    Long.class)).containsExactly(3L);
            notifier.notifyDue();
            assertThat(jdbc.queryForList("""
                    SELECT user_id FROM notification WHERE type='SCENERY_BLOOM' AND target_id=2 ORDER BY id
                    """, Long.class)).containsExactly(3L, 2L);
        } finally {
            jdbc.update("DELETE FROM notification WHERE type='SCENERY_BLOOM' AND target_id=2 AND user_id IN (2,3)");
            jdbc.update("DELETE FROM scenery_wish WHERE user_id IN (2,3) AND spot_id=2");
        }
    }

    @Test
    @Transactional
    void changesToTheSeasonWhileProcessingABatchApplyToUnsentWishes() {
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id,target_month) VALUES(2,1,12),(3,3,NULL)");
        var sender = mock(NotificationService.class);
        doAnswer(call -> {
            notifications.send(call.getArgument(0));
            jdbc.update("UPDATE scenery_spot SET bloom_months_json=JSON_ARRAY(4,5) WHERE id=3");
            return null;
        }).when(sender).send(any());

        new SceneryBloomNotifier(client, DECEMBER, sender, transactions).notifyDue();

        assertThat(jdbc.queryForList("SELECT spot_id FROM scenery_wish WHERE notified=1", Long.class))
                .containsExactly(1L);
    }

    @Test
    void restartsAtTheFirstWishWhenShanghaiEntersANewYear() {
        var now = new AtomicReference<>(Instant.parse("2026-12-31T15:59:59Z"));
        var clock = mock(Clock.class);
        when(clock.getZone()).thenReturn(DECEMBER.getZone());
        when(clock.instant()).thenAnswer(call -> now.get());
        var sender = mock(NotificationService.class);
        doAnswer(call -> {
            notifications.send(call.getArgument(0));
            now.set(Instant.parse("2026-12-31T16:00:01Z"));
            return null;
        }).when(sender).send(any());
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id,target_month) VALUES(2,3,1),(2,1,12),(2,2,12)");
        try {
            new SceneryBloomNotifier(client, clock, sender, transactions).notifyDue();
            assertThat(jdbc.queryForList("SELECT target_id FROM notification WHERE type='SCENERY_BLOOM' ORDER BY id",
                    Long.class)).containsExactly(1L, 3L);
            assertThat(jdbc.queryForList("SELECT spot_id FROM scenery_wish WHERE notified=0", Long.class))
                    .containsExactly(2L);
        } finally {
            clearBloomData();
        }
    }

    @Test
    void crossingMidnightDuringClaimRollsBackTheOldMonth() {
        var now = new AtomicReference<>(Instant.parse("2026-12-31T15:59:59Z"));
        var clock = mock(Clock.class);
        when(clock.getZone()).thenReturn(DECEMBER.getZone());
        when(clock.instant()).thenAnswer(call -> now.get());
        var manager = mock(PlatformTransactionManager.class, delegatesTo(transactions));
        doAnswer(call -> {
            var transaction = transactions.getTransaction(call.getArgument(0));
            now.set(Instant.parse("2026-12-31T16:00:01Z"));
            return transaction;
        }).when(manager).getTransaction(any());
        jdbc.update("INSERT INTO scenery_wish(user_id,spot_id,target_month) VALUES(2,1,12)");
        try {
            new SceneryBloomNotifier(client, clock, notifications, manager).notifyDue();
            assertThat(jdbc.queryForObject("SELECT notified FROM scenery_wish WHERE user_id=2 AND spot_id=1",
                    Boolean.class)).isFalse();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE type='SCENERY_BLOOM'",
                    Integer.class)).isZero();
        } finally {
            clearBloomData();
        }
    }

    @Test
    void honorsChangesCommittedByAnotherConnectionAfterTheBatchWasRead() {
        var writer = new TransactionTemplate(transactions);
        writer.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        var sender = mock(NotificationService.class);
        doAnswer(call -> {
            notifications.send(call.getArgument(0));
            writer.executeWithoutResult(status -> {
                jdbc.update("UPDATE scenery_wish SET target_month=NULL WHERE spot_id IN (2,3)");
                jdbc.update("UPDATE scenery_wish SET target_month=6 WHERE spot_id=4");
                jdbc.update("DELETE FROM scenery_wish WHERE spot_id=5");
            });
            return null;
        }).doAnswer(call -> {
            notifications.send(call.getArgument(0));
            return null;
        }).when(sender).send(any());
        jdbc.update("""
                INSERT INTO scenery_wish(user_id,spot_id,target_month)
                VALUES(2,1,12),(2,2,12),(2,3,12),(2,4,12),(2,5,12)
                """);
        try {
            new SceneryBloomNotifier(client, DECEMBER, sender, transactions).notifyDue();
            assertThat(jdbc.queryForList("SELECT target_id FROM notification WHERE type='SCENERY_BLOOM' ORDER BY id",
                    Long.class)).containsExactly(1L, 3L);
            assertThat(jdbc.queryForList("SELECT spot_id FROM scenery_wish WHERE notified=0 ORDER BY id", Long.class))
                    .containsExactly(2L, 4L);
        } finally {
            clearBloomData();
        }
    }

    private void clearBloomData() {
        jdbc.update("DELETE FROM notification WHERE type='SCENERY_BLOOM' AND user_id=2 AND target_id BETWEEN 1 AND 5");
        jdbc.update("DELETE FROM scenery_wish WHERE user_id=2 AND spot_id BETWEEN 1 AND 5");
    }

    @Test
    void concurrentAndRepeatedRunsOnlyNotifyDueWishesOnce() throws Exception {
        // Neither worker can start its first claim until both have read the same batch.
        var ready = new CyclicBarrier(2);
        var attempts = new AtomicInteger();
        var manager = mock(PlatformTransactionManager.class, delegatesTo(transactions));
        doAnswer(call -> {
            if (attempts.incrementAndGet() <= 2) ready.await(5, TimeUnit.SECONDS);
            return transactions.getTransaction(call.getArgument(0));
        }).when(manager).getTransaction(any());
        jdbc.update("""
                INSERT INTO scenery_wish(user_id,spot_id,target_month) VALUES
                (2,1,12),(2,3,NULL),(3,3,6),(3,1,NULL)
                """);
        var pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Void> run = () -> {
                new SceneryBloomNotifier(client, DECEMBER, notifications, manager).notifyDue();
                return null;
            };
            var first = pool.submit(run);
            var second = pool.submit(run);
            first.get(10, TimeUnit.SECONDS);
            second.get(10, TimeUnit.SECONDS);
            assertThat(ready.isBroken()).isFalse();
            assertThat(attempts.get()).isGreaterThanOrEqualTo(2);
            new SceneryBloomNotifier(client, DECEMBER, notifications, transactions).notifyDue();
            assertThat(jdbc.queryForList("""
                    SELECT target_id FROM notification WHERE type='SCENERY_BLOOM' AND target_type='SCENERY_SPOT'
                    AND user_id=2 ORDER BY target_id
                    """, Long.class)).containsExactly(1L, 3L);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE notified=1", Integer.class)).isEqualTo(2);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE type='SCENERY_BLOOM' AND user_id=3",
                    Integer.class)).isZero();
            var page = call(get("/api/notifications").param("category", "SYSTEM"), 2, 200);
            assertThat(page.at("/items/0/type").asText()).isEqualTo("SCENERY_BLOOM");
            assertThat(page.at("/items/0/targetId").isTextual()).isTrue();
        } finally {
            pool.shutdownNow();
            jdbc.update("DELETE FROM notification WHERE type='SCENERY_BLOOM' AND user_id IN (2,3) AND target_id IN (1,3)");
            jdbc.update("DELETE FROM scenery_wish WHERE user_id IN (2,3) AND spot_id IN (1,3)");
        }
    }

    private JsonNode call(MockHttpServletRequestBuilder request, long user, int expected) throws Exception {
        var response = mvc.perform(request.contentType("application/json").header("Authorization", "Bearer " + tokens.issue(user)))
                .andExpect(status().is(expected)).andReturn().getResponse();
        var result = json.readTree(response.getContentAsByteArray());
        assertThat(result.get("code").intValue()).isEqualTo(expected == 200 ? 0 : expected * 100 + 1);
        return result.path("data");
    }
}
