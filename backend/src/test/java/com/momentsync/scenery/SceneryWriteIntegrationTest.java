package com.momentsync.scenery;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.memory.Inputs;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.*;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

import javax.imageio.ImageIO;

@SpringBootTest(
        properties = {
            "moment.auth.secret=scenery-write-test-secret-at-least-32-bytes",
            "app.capsules.notify-initial-delay-ms=3600000"
        })
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SceneryWriteIntegrationTest {
    private static Path uploads;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired JwtTokenService tokens;
    @Autowired SceneryPostcardService postcards;
    @Autowired PlatformTransactionManager transactions;
    @MockitoSpyBean SceneryStampService stamps;

    @DynamicPropertySource
    static void environment(DynamicPropertyRegistry r) throws IOException {
        String url =
                System.getenv()
                        .getOrDefault(
                                "SCENERY_TEST_DB_URL",
                                "jdbc:h2:mem:scenerywrite;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:")
                && !url.matches("jdbc:mysql://[^/]+/moment_week3_test_[a-zA-Z0-9_]+"))
            throw new IllegalArgumentException("Only an isolated Week 3 test database is allowed");
        r.add("spring.datasource.url", () -> url);
        r.add(
                "spring.datasource.username",
                () -> System.getenv().getOrDefault("SCENERY_TEST_DB_USER", "sa"));
        r.add("spring.datasource.password", () -> "");
        uploads = Files.createTempDirectory("moment-week3-write-");
        r.add("moment.media.directory", () -> uploads.toString());
    }

    @BeforeAll
    void initialize() throws Exception {
        for (String file : List.of("schema.sql", "seed.sql")) {
            String sql =
                    Files.readString(Path.of("../database", file))
                            .replaceAll("(?is)CREATE DATABASE.*?;", "")
                            .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) db.execute(statement);
        }
    }

    @BeforeEach
    void clearCardsAndStamps() {
        db.update("DELETE FROM scenery_stamp");
        db.update("DELETE FROM scenery_postcard");
    }

    @AfterAll
    void cleanFiles() throws IOException {
        try (var files = Files.walk(uploads)) {
            for (var p : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
        }
    }

    ResultActions as(long user, MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(
                req.header("Authorization", "Bearer " + tokens.issue(user))
                        .contentType("application/json"));
    }

    JsonNode data(ResultActions result) throws Exception {
        return json.readTree(
                        result.andExpect(status().isOk())
                                .andReturn()
                                .getResponse()
                                .getContentAsString())
                .path("data");
    }

    ObjectNode postBody() {
        return json.createObjectNode().put("title", "风物纪念").put("content", "今日校园实拍");
    }

    JsonNode publish(ObjectNode body) throws Exception {
        return data(as(2, post("/api/posts").content(body.toString())));
    }

    String image(long user, String purpose) throws Exception {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", out);
        return data(mvc.perform(
                        multipart("/api/files/images")
                                .file(
                                        new MockMultipartFile(
                                                "file",
                                                "photo.png",
                                                "image/png",
                                                out.toByteArray()))
                                .param("purpose", purpose)
                                .header("Authorization", "Bearer " + tokens.issue(user))))
                .path("imageUrl")
                .asText();
    }

    ObjectNode cardBody(String url) {
        return json.createObjectNode().put("spotId", "1").put("imageUrl", url);
    }

    JsonNode save(long user, ObjectNode body) throws Exception {
        return data(as(user, post("/api/scenery/postcards").content(body.toString())));
    }

    long count(String table) {
        return db.queryForObject("SELECT COUNT(*) FROM " + table, Long.class);
    }

    @Test
    void ordinaryPostKeepsFlatContractAndDoesNotStamp() throws Exception {
        var p = publish(postBody());
        assertThat(p.path("id").isTextual()).isTrue();
        assertThat(p.path("post").isMissingNode()).isTrue();
        assertThat(p.path("newlyUnlockedStamp").isNull()).isTrue();
        assertThat(count("scenery_stamp")).isZero();
    }

    @Test
    void firstPostWinsAndRepeatKeepsFirstSourceAndTime() throws Exception {
        var p = publish(postBody().put("scenerySpotId", "1"));
        assertThat(p.path("scenerySpotId").asText()).isEqualTo("1");
        assertThat(p.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo("1");
        assertThat(p.at("/newlyUnlockedStamp/stampLabel").asText()).isNotBlank();
        assertThat(p.at("/newlyUnlockedStamp/stampedAt").asText())
                .matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}");
        var original = db.queryForMap("SELECT * FROM scenery_stamp WHERE user_id=2 AND spot_id=1");
        assertThat(
                        publish(postBody().put("scenerySpotId", "1"))
                                .path("newlyUnlockedStamp")
                                .isNull())
                .isTrue();
        assertThat(save(2, cardBody(image(2, "POSTCARD"))).path("newlyUnlockedStamp").isNull())
                .isTrue();
        assertThat(db.queryForMap("SELECT * FROM scenery_stamp WHERE user_id=2 AND spot_id=1"))
                .isEqualTo(original);
        assertThat(original.get("first_post_id").toString()).isEqualTo(p.path("id").asText());
        assertThat(original.get("first_postcard_id")).isNull();
        assertThat(
                        data(as(2, get("/api/posts/" + p.path("id").asText())))
                                .path("scenerySpotId")
                                .asText())
                .isEqualTo("1");
    }

    @Test
    void firstCardWinsAndItsImageStillLoadsWithoutChangingPurpose() throws Exception {
        String url = image(2, "POSTCARD");
        var saved = save(2, cardBody(url));
        assertThat(saved.at("/postcard/id").isTextual()).isTrue();
        assertThat(saved.at("/postcard/spotId").asText()).isEqualTo("1");
        assertThat(saved.at("/postcard/templateCode").asText()).isEqualTo("VERTICAL_STAMP_34");
        assertThat(saved.at("/postcard/visibility").asText()).isEqualTo("PUBLIC");
        assertThat(saved.at("/postcard/status").asText()).isEqualTo("PENDING");
        assertThat(saved.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo("1");
        assertThat(
                        publish(postBody().put("scenerySpotId", "1"))
                                .path("newlyUnlockedStamp")
                                .isNull())
                .isTrue();
        var row = db.queryForMap("SELECT * FROM scenery_stamp WHERE user_id=2 AND spot_id=1");
        assertThat(row.get("first_post_id")).isNull();
        assertThat(row.get("first_postcard_id").toString())
                .isEqualTo(saved.at("/postcard/id").asText());
        assertThat(
                        db.queryForObject(
                                "SELECT purpose FROM media_asset WHERE source_url=?",
                                String.class,
                                url))
                .isEqualTo("GENERAL");
        mvc.perform(get(java.net.URI.create(url).getPath()))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"));
        as(2, post("/api/posts").content(postBody().put("imageUrl", url).toString()))
                .andExpect(status().isBadRequest());
        mvc.perform(get(java.net.URI.create(url).getPath())).andExpect(status().isOk());
    }

    @Test
    void privateAndTextOnlyPostsStampAndCapsuleResponseDoesNotLeakContent() throws Exception {
        assertThat(
                        publish(postBody().put("scenerySpotId", "2").put("visibility", "PRIVATE"))
                                .path("newlyUnlockedStamp")
                                .isObject())
                .isTrue();
        var p =
                publish(
                        postBody()
                                .put("scenerySpotId", "3")
                                .put("eventDate", LocalDate.now().minusDays(1).toString())
                                .put("unlockAt", Inputs.format(LocalDateTime.now().plusDays(10))));
        assertThat(p.path("locked").asBoolean()).isTrue();
        assertThat(p.path("content").isMissingNode()).isTrue();
        assertThat(p.path("media").isMissingNode()).isTrue();
        assertThat(p.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo("3");
    }

    @Test
    void editingPreservesAssociationWithoutIssuingAnotherStamp() throws Exception {
        String id = publish(postBody().put("scenerySpotId", "1")).path("id").asText();
        for (var body :
                List.of(
                        postBody(),
                        postBody().putNull("scenerySpotId"),
                        postBody().put("scenerySpotId", "1"))) {
            var edited = data(as(2, put("/api/posts/" + id).content(body.toString())));
            assertThat(edited.path("scenerySpotId").asText()).isEqualTo("1");
            assertThat(edited.path("newlyUnlockedStamp").isMissingNode()).isTrue();
        }
        as(
                        2,
                        put("/api/posts/" + id)
                                .content(
                                        postBody()
                                                .put("scenerySpotId", "2")
                                                .put("title", "不能保存")
                                                .toString()))
                .andExpect(status().isBadRequest());
        assertThat(db.queryForObject("SELECT title FROM post WHERE id=?", String.class, id))
                .isEqualTo("风物纪念");
        String ordinary = publish(postBody()).path("id").asText();
        as(
                        2,
                        put("/api/posts/" + ordinary)
                                .content(postBody().put("scenerySpotId", "1").toString()))
                .andExpect(status().isBadRequest());
        as(2, delete("/api/posts/" + id)).andExpect(status().isOk());
        assertThat(count("scenery_stamp")).isEqualTo(1);
    }

    @Test
    void invalidOrUnknownSpotDoesNotCreateContent() throws Exception {
        long before = count("post");
        for (String id : List.of("", " ", "0", "-1", "1.0", "9223372036854775808"))
            as(2, post("/api/posts").content(postBody().put("scenerySpotId", id).toString()))
                    .andExpect(status().isBadRequest());
        as(2, post("/api/posts").content(postBody().put("scenerySpotId", 1).toString()))
                .andExpect(status().isBadRequest());
        as(2, post("/api/posts").content(postBody().put("scenerySpotId", "999999").toString()))
                .andExpect(status().isNotFound());
        assertThat(count("post")).isEqualTo(before);
        assertThat(count("scenery_stamp")).isZero();
    }

    @Test
    void badTagAndModerationDoNotStamp() throws Exception {
        var body = postBody().put("scenerySpotId", "1");
        body.putArray("tagIds").add("999999");
        as(2, post("/api/posts").content(body.toString())).andExpect(status().isBadRequest());
        String word =
                db.queryForObject(
                        "SELECT word FROM sensitive_word WHERE status='ACTIVE' LIMIT 1",
                        String.class);
        as(
                        2,
                        post("/api/posts")
                                .content(
                                        postBody()
                                                .put("scenerySpotId", "1")
                                                .put("content", word)
                                                .toString()))
                .andExpect(status().isUnprocessableEntity());
        as(
                        2,
                        post("/api/scenery/postcards")
                                .content(
                                        cardBody(image(2, "POSTCARD"))
                                                .put("blessingText", word)
                                                .toString()))
                .andExpect(status().isUnprocessableEntity());
        assertThat(count("scenery_stamp")).isZero();
        assertThat(count("scenery_postcard")).isZero();
    }

    @Test
    void cardValidationOwnershipAndProtectedMedia() throws Exception {
        String url = image(2, "POSTCARD");
        for (var body :
                List.of(
                        cardBody(url).put("blessingText", "字".repeat(121)),
                        cardBody(url).put("templateCode", "UNKNOWN"),
                        cardBody(url).put("visibility", "CONNECTIONS"),
                        cardBody(url).put("spotId", 1),
                        cardBody(url).put("spotId", ""),
                        cardBody("https://example.com/a.png"),
                        cardBody("/api/files/images/00000000-0000-0000-0000-000000000000.png"),
                        cardBody(image(2, "POST")))) {
            as(2, post("/api/scenery/postcards").content(body.toString()))
                    .andExpect(status().isBadRequest());
        }
        as(3, post("/api/scenery/postcards").content(cardBody(url).toString()))
                .andExpect(status().isForbidden());
        as(
                        2,
                        post("/api/scenery/postcards")
                                .content(cardBody(url).put("spotId", "999999").toString()))
                .andExpect(status().isNotFound());
        assertThat(count("scenery_postcard")).isZero();
        assertThat(count("scenery_stamp")).isZero();
        assertThat(
                        save(2, cardBody(url).put("blessingText", "字".repeat(120)))
                                .at("/postcard/blessingText")
                                .asText())
                .hasSize(120);
    }

    @Test
    void mineIncludesOwnPrivateCardsOnlyAndUsesStablePagination() throws Exception {
        String url = image(2, "POSTCARD");
        var first = save(2, cardBody(url));
        var second = save(2, cardBody(url).put("visibility", "PRIVATE"));
        save(3, cardBody(image(3, "POSTCARD")));
        db.update("UPDATE scenery_postcard SET created_at='2026-12-01 12:00:00'");
        var one = data(as(2, get("/api/scenery/postcards/mine?size=1")));
        assertThat(one.path("total").asInt()).isEqualTo(2);
        assertThat(one.path("page").asInt()).isEqualTo(1);
        assertThat(one.path("size").asInt()).isEqualTo(1);
        assertThat(one.at("/items/0/id").asText()).isEqualTo(second.at("/postcard/id").asText());
        assertThat(one.at("/items/0/visibility").asText()).isEqualTo("PRIVATE");
        var two = data(as(2, get("/api/scenery/postcards/mine?size=1&page=2")));
        assertThat(two.at("/items/0/id").asText()).isEqualTo(first.at("/postcard/id").asText());
        var empty = data(as(2, get("/api/scenery/postcards/mine?page=3&size=1")));
        assertThat(empty.path("items").isEmpty()).isTrue();
        assertThat(empty.path("total").asInt()).isEqualTo(2);
        for (String query : List.of("page=0", "size=0", "size=51", "page=100001", "page=no"))
            as(2, get("/api/scenery/postcards/mine?" + query)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/scenery/postcards/mine")).andExpect(status().isUnauthorized());
        mvc.perform(
                        post("/api/scenery/postcards")
                                .contentType("application/json")
                                .content(cardBody(url).toString()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void largeSpotIdsRemainStrings() throws Exception {
        long id = 9007199254740993L;
        db.update(
                "INSERT INTO"
                    + " scenery_spot(id,code,name,campus,location_hint,category,bloom_months_json,stamp_label,map_x,map_y,description,fallback_quotes_json)"
                    + " VALUES(?, 'test_large', '大编号', 'YUEHAI', '测试', 'BUILDING', '[]', '大编号', 50,"
                    + " 50, '测试', '[]')",
                id);
        var p = publish(postBody().put("scenerySpotId", Long.toString(id)));
        assertThat(p.path("scenerySpotId").isTextual()).isTrue();
        assertThat(p.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo(Long.toString(id));
        var c = save(2, cardBody(image(2, "POSTCARD")).put("spotId", Long.toString(id)));
        assertThat(c.at("/postcard/spotId").asText()).isEqualTo(Long.toString(id));
    }

    @Test
    void exceptionAfterStampRollsBackPostMediaAndStamp() throws Exception {
        long posts = count("post"), media = count("post_media");
        doAnswer(
                        invocation -> {
                            invocation.callRealMethod();
                            throw new IllegalStateException("injected failure after stamp");
                        })
                .when(
                        org.springframework.test.util.AopTestUtils
                                .<SceneryStampService>getUltimateTargetObject(stamps))
                .unlock(eq(2L), eq(1L), any(), any());
        as(
                        2,
                        post("/api/posts")
                                .content(
                                        postBody()
                                                .put("scenerySpotId", "1")
                                                .put("imageUrl", image(2, "POST"))
                                                .toString()))
                .andExpect(status().isInternalServerError());
        assertThat(count("post")).isEqualTo(posts);
        assertThat(count("post_media")).isEqualTo(media);
        assertThat(count("scenery_stamp")).isZero();
    }

    @Test
    void exceptionAfterStampRollsBackCardAndStamp() throws Exception {
        doAnswer(
                        invocation -> {
                            invocation.callRealMethod();
                            throw new IllegalStateException("injected failure after stamp");
                        })
                .when(
                        org.springframework.test.util.AopTestUtils
                                .<SceneryStampService>getUltimateTargetObject(stamps))
                .unlock(eq(2L), eq(1L), any(), any());
        as(2, post("/api/scenery/postcards").content(cardBody(image(2, "POSTCARD")).toString()))
                .andExpect(status().isInternalServerError());
        assertThat(count("scenery_postcard")).isZero();
        assertThat(count("scenery_stamp")).isZero();
    }

    @Test
    void concurrentPostAndCardProduceExactlyOneFirstStamp() throws Exception {
        String url = image(2, "POSTCARD");
        var gate = new CyclicBarrier(2);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<JsonNode> post =
                    pool.submit(
                            () -> {
                                gate.await(10, TimeUnit.SECONDS);
                                return publish(postBody().put("scenerySpotId", "1"));
                            });
            Future<JsonNode> card =
                    pool.submit(
                            () -> {
                                gate.await(10, TimeUnit.SECONDS);
                                return save(2, cardBody(url));
                            });
            var responses = List.of(post.get(20, TimeUnit.SECONDS), card.get(20, TimeUnit.SECONDS));
            assertThat(
                            responses.stream()
                                    .filter(r -> r.path("newlyUnlockedStamp").isObject())
                                    .count())
                    .isEqualTo(1);
            assertThat(count("scenery_stamp")).isEqualTo(1);
            var row = db.queryForMap("SELECT * FROM scenery_stamp");
            assertThat((row.get("first_post_id") == null) ^ (row.get("first_postcard_id") == null))
                    .isTrue();
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void rolledBackFirstWriterDoesNotConsumeStampForWaitingWriter() throws Exception {
        String url = image(2, "POSTCARD");
        var ready = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first =
                    pool.submit(
                            () ->
                                    new TransactionTemplate(transactions)
                                            .executeWithoutResult(
                                                    tx -> {
                                                        var result =
                                                                postcards.save(
                                                                        2,
                                                                        new SceneryPostcardRequest(
                                                                                1,
                                                                                url,
                                                                                "",
                                                                                "VERTICAL_STAMP_34",
                                                                                "PUBLIC"));
                                                        assertThat(result.newlyUnlockedStamp())
                                                                .isNotNull();
                                                        ready.countDown();
                                                        try {
                                                            if (!release.await(
                                                                    10, TimeUnit.SECONDS))
                                                                throw new IllegalStateException(
                                                                        "timeout");
                                                        } catch (InterruptedException ex) {
                                                            Thread.currentThread().interrupt();
                                                            throw new RuntimeException(ex);
                                                        }
                                                        tx.setRollbackOnly();
                                                    }));
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            var enteringSpotLock = new CountDownLatch(1);
            doAnswer(
                            invocation -> {
                                enteringSpotLock.countDown();
                                return invocation.callRealMethod();
                            })
                    .when(
                            org.springframework.test.util.AopTestUtils
                                    .<SceneryStampService>getUltimateTargetObject(stamps))
                    .lockSpot(1L);
            Future<JsonNode> second =
                    pool.submit(() -> publish(postBody().put("scenerySpotId", "1")));
            assertThat(enteringSpotLock.await(10, TimeUnit.SECONDS)).isTrue();
            release.countDown();
            first.get(20, TimeUnit.SECONDS);
            assertThat(second.get(20, TimeUnit.SECONDS).path("newlyUnlockedStamp").isObject())
                    .isTrue();
            assertThat(count("scenery_postcard")).isZero();
            assertThat(count("scenery_stamp")).isEqualTo(1);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void concurrentCrossUseOfOneImageCannotCreateBothPostAndPostcard() throws Exception {
        String url = image(2, "POSTCARD");
        var gate = new CyclicBarrier(2);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Integer> post =
                    pool.submit(
                            () -> {
                                gate.await(10, TimeUnit.SECONDS);
                                return as(
                                                2,
                                                post("/api/posts")
                                                        .content(
                                                                postBody()
                                                                        .put("imageUrl", url)
                                                                        .toString()))
                                        .andReturn()
                                        .getResponse()
                                        .getStatus();
                            });
            Future<Integer> card =
                    pool.submit(
                            () -> {
                                gate.await(10, TimeUnit.SECONDS);
                                return as(
                                                2,
                                                post("/api/scenery/postcards")
                                                        .content(cardBody(url).toString()))
                                        .andReturn()
                                        .getResponse()
                                        .getStatus();
                            });
            assertThat(List.of(post.get(20, TimeUnit.SECONDS), card.get(20, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 400);
            long uses =
                    db.queryForObject(
                                    "SELECT COUNT(*) FROM post_media WHERE media_url=?",
                                    Long.class,
                                    url)
                            + db.queryForObject(
                                    "SELECT COUNT(*) FROM scenery_postcard WHERE image_url=?",
                                    Long.class,
                                    url);
            assertThat(uses).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void reusingAnotherSpotAfterFirstStampKeepsSelectedSpotAndName() throws Exception {
        var first = publish(postBody().put("scenerySpotId", "1").put("campusLocation", "文山湖荷影"));
        assertThat(first.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo("1");

        // 首次点亮后再次选用别的风物发布：关联、地点和名称都必须是本次选定的，不能停在「文山湖荷影」。
        var second = publish(postBody().put("scenerySpotId", "2").put("campusLocation", "至月岭荔枝林"));
        assertThat(second.path("scenerySpotId").asText()).isEqualTo("2");
        assertThat(second.path("scenerySpotName").asText()).isEqualTo("至月岭荔枝林");
        assertThat(second.path("campusLocation").asText()).isEqualTo("至月岭荔枝林");
        assertThat(second.at("/newlyUnlockedStamp/spotId").asText()).isEqualTo("2");
        assertThat(second.at("/newlyUnlockedStamp/spotName").asText()).isEqualTo("至月岭荔枝林");

        // 已点亮的风物再次发布时不再弹盖章，但关联与地点仍是本次选定的值。
        var third = publish(postBody().put("scenerySpotId", "2").put("campusLocation", "至月岭荔枝林"));
        assertThat(third.path("newlyUnlockedStamp").isNull()).isTrue();
        assertThat(third.path("scenerySpotId").asText()).isEqualTo("2");
        assertThat(third.path("scenerySpotName").asText()).isEqualTo("至月岭荔枝林");

        var detail = data(as(2, get("/api/posts/" + third.path("id").asText())));
        assertThat(detail.path("scenerySpotId").asText()).isEqualTo("2");
        assertThat(detail.path("scenerySpotName").asText()).isEqualTo("至月岭荔枝林");
        assertThat(detail.path("campusLocation").asText()).isEqualTo("至月岭荔枝林");
    }
}
