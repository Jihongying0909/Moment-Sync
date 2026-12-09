package com.momentsync.scenery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "moment.auth.secret=test-scenery-discovery-secret-longer-than-32-bytes")
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
class SceneryDiscoveryIntegrationTest {
    private static final String SPOTS = "/api/scenery/spots";
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate db;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired Clock clock;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry settings) {
        String url = System.getenv().getOrDefault("SCENERY_TEST_DB_URL",
                "jdbc:h2:mem:scenery_discovery;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week3_test_[a-zA-Z0-9_]+"))
            throw new IllegalArgumentException("风物测试需要独立的 moment_week3_test_* 数据库");
        settings.add("spring.datasource.url", () -> url);
        settings.add("spring.datasource.username", () -> System.getenv().getOrDefault("SCENERY_TEST_DB_USER", "sa"));
        settings.add("spring.datasource.password", () -> System.getenv().getOrDefault("SCENERY_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void schema() throws Exception {
        for (String file : List.of("schema.sql", "seed.sql")) {
            String sql = Files.readString(Path.of("../database", file))
                    .replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) db.execute(statement);
        }
    }

    private ResultActions as(int user, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.header("Authorization", "Bearer " + tokens.issue(user)).contentType("application/json"));
    }

    private JsonNode data(int viewer, MockHttpServletRequestBuilder request) throws Exception {
        byte[] raw = as(viewer, request).andExpect(status().isOk()).andExpect(jsonPath("$.code").value(0))
                .andReturn().getResponse().getContentAsByteArray();
        return json.readTree(raw).get("data");
    }

    @Test
    void listsFilteredAlbumAndViewerSpecificDetail() throws Exception {
        db.update("INSERT INTO scenery_stamp(user_id,spot_id) VALUES (2,3),(3,3)");
        db.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES (2,3)");
        db.update("""
                INSERT INTO scenery_postcard(user_id,spot_id,image_url,visibility,status)
                VALUES (2,3,'a','PUBLIC','APPROVED'),(2,3,'b','PRIVATE','PENDING'),(3,3,'c','PRIVATE','PENDING')
                """);
        var album = data(2, get(SPOTS + "?campus=YUEHAI&category=FLORA&month=12"));
        assertThat(album.get("totalCount").asInt()).isEqualTo(album.get("items").size()).isPositive();
        assertThat(album.get("unlockedCount").asInt()).isOne();
        for (var item : album.get("items")) {
            assertThat(item.get("id").isTextual()).isTrue();
            assertThat(item.get("campus").asText()).isEqualTo("YUEHAI");
            assertThat(item.get("category").asText()).isEqualTo("FLORA");
            assertThat(item.get("inSeason").asBoolean()).isTrue();
            assertThat(item.has("fallbackQuotes")).isFalse();
        }
        assertThat(data(2, get(SPOTS + "?month=8")).get("items").findValuesAsText("id")).doesNotContain("3");
        int month = LocalDate.now(clock).getMonthValue();
        assertThat(data(2, get(SPOTS + "?inSeasonOnly=true"))).isEqualTo(data(2, get(SPOTS + "?month=" + month)));
        var spot = data(2, get(SPOTS + "/3"));
        assertThat(spot.get("stamped").asBoolean()).isTrue();
        assertThat(spot.get("stampedAt").isTextual()).isTrue();
        assertThat(spot.get("wished").asBoolean()).isTrue();
        assertThat(spot.get("stampUserCount").asInt()).isEqualTo(2);
        assertThat(spot.get("wishUserCount").asInt()).isOne();
        assertThat(spot.get("postcardCount").asInt()).isEqualTo(2);
        assertThat(spot.get("fallbackQuotes").size()).isEqualTo(3);
        var other = data(1, get(SPOTS + "/3"));
        assertThat(other.get("stamped").asBoolean()).isFalse();
        assertThat(other.get("wished").asBoolean()).isFalse();
        assertThat(other.get("postcardCount").asInt()).isOne();
    }

    private void user(int id) {
        db.update("INSERT INTO `user`(id,username,password_hash,nickname) VALUES(?,?,?,?)",
                id, "scenery_" + id, "unused", "同学" + id);
    }

    @Test
    void publicFeedUsesAuthorFriendFollowerAndStrangerPermissions() throws Exception {
        user(810);
        user(811);
        db.update("DELETE FROM user_follow WHERE follower_id=3 AND followee_id=2");
        db.update("INSERT INTO user_follow(follower_id,followee_id) VALUES(810,2)");
        db.update("UPDATE post SET scenery_spot_id=3 WHERE id IN (1,3,5)");
        db.update("UPDATE post SET visibility='CONNECTIONS' WHERE id=3");
        db.update("UPDATE post SET unlock_at='2099-01-01' WHERE id=5");
        db.update("""
                INSERT INTO post(id,user_id,title,content,visibility,status,scenery_spot_id)
                VALUES(801,2,'私密','文字','PRIVATE','PUBLISHED',3),(802,2,'下架','文字','PUBLIC','HIDDEN',3)
                """);
        db.update("INSERT INTO post_media(post_id,media_type,media_url,sort_order) VALUES (1,'IMAGE','/first.jpg',-1)");
        String wall = SPOTS + "/3/feed";
        assertThat(data(2, get(wall)).get("items").findValuesAsText("id")).containsExactlyInAnyOrder("801","3","1");
        for (int relation : List.of(3,810)) {
            assertThat(data(relation, get(wall)).get("items").findValuesAsText("id")).containsExactlyInAnyOrder("3","1");
        }
        var stranger = data(811, get(wall));
        assertThat(stranger.get("total").asInt()).isOne();
        var item = stranger.at("/items/0");
        assertThat(item.get("authorId").asText()).isEqualTo("2");
        assertThat(item.get("coverUrl").asText()).isEqualTo("/first.jpg");
        assertThat(item.get("likeCount").asInt()).isOne();
        assertThat(item.get("commentCount").asInt()).isEqualTo(2);
        assertThat(data(2, get(wall + "?scope=mine")).get("items").findValuesAsText("id"))
                .containsExactlyInAnyOrder("801","3","1");
    }

    @Test
    void paginatesMixedTimelineWithCollidingIdsAndFiltersPrivateCards() throws Exception {
        db.update("UPDATE post SET scenery_spot_id=3,created_at='2026-01-01' WHERE id=1");
        db.update("""
                INSERT INTO scenery_postcard(id,user_id,spot_id,image_url,visibility,status,created_at,blessing_text)
                VALUES(1,2,3,'/private','PRIVATE','PENDING','2026-01-01','平安'),
                      (2,3,3,'/other','PRIVATE','PENDING','2026-05-01','保密'),
                      (3,3,3,'/public','PUBLIC','APPROVED','2026-02-01','你好'),
                      (4,2,4,'/else','PUBLIC','APPROVED','2026-06-01','另一个点位')
                """);
        String wall = SPOTS + "/3/feed";
        var first = data(2, get(wall + "?scope=mine&size=1"));
        assertThat(first.get("total").asInt()).isEqualTo(2);
        assertThat(first.at("/items/0/itemType").asText()).isEqualTo("POST");
        var next = data(2, get(wall + "?scope=mine&size=1&page=2")).at("/items/0");
        assertThat(next.get("itemType").asText()).isEqualTo("POSTCARD");
        assertThat(next.get("id").asText()).isEqualTo("1");
        assertThat(next.get("blessingText").asText()).isEqualTo("平安");
        assertThat(next.get("templateCode").asText()).isEqualTo("VERTICAL_STAMP_34");
        assertThat(data(2, get(wall + "?scope=postcards")).get("items").findValuesAsText("id")).containsExactly("3","1");
        assertThat(data(1, get(wall + "?scope=postcards")).get("items").findValuesAsText("id")).containsExactly("3");
        var end = data(2, get(wall + "?scope=mine&size=1&page=3"));
        assertThat(end.get("total").asInt()).isEqualTo(2);
        assertThat(end.get("items").size()).isZero();
    }

    @Test
    void upsertsWishResetsReminderAndRanksOnlyActiveCandidatesAtTheSpot() throws Exception {
        for (int id = 810; id <= 822; id++) {
            user(id);
            db.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES (?,3)", id);
        }
        db.update("UPDATE `user` SET status='DISABLED' WHERE id=810");
        db.update("INSERT INTO user_interest_tag(user_id,tag_id) VALUES(822,1)");
        db.update("INSERT INTO scenery_wish(user_id,spot_id) VALUES (3,4)");
        String wish = SPOTS + "/3/wish";
        var response = data(2, post(wish));
        assertThat(response.get("wished").asBoolean()).isTrue();
        assertThat(response.get("wishUserCount").asInt()).isEqualTo(14);
        var matches = response.get("matchedUsers");
        assertThat(matches.findValuesAsText("userId")).containsExactly("822","811","812","813","814","815","816","817","818","819");
        assertThat(matches.get(0).get("similarityScore").asInt()).isPositive();
        assertThat(matches.get(1).get("similarityScore").asInt()).isZero();
        db.update("UPDATE scenery_wish SET notified=1 WHERE user_id=2 AND spot_id=3");
        data(2, post(wish).content("{\"targetMonth\":5}"));
        assertThat(db.queryForObject("SELECT target_month FROM scenery_wish WHERE user_id=2 AND spot_id=3", Integer.class)).isEqualTo(5);
        assertThat(db.queryForObject("SELECT notified FROM scenery_wish WHERE user_id=2 AND spot_id=3", Integer.class)).isZero();
        for (int i = 0; i < 2; i++) {
            var removed = data(2, delete(wish));
            assertThat(removed.get("wished").asBoolean()).isFalse();
            assertThat(removed.get("wishUserCount").asInt()).isEqualTo(13);
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentRequestsLeaveOneWish() throws Exception {
        int viewer = 8199;
        int previousCount = db.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE spot_id=19", Integer.class);
        user(viewer);
        String wish = SPOTS + "/19/wish";
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(4);
        try {
            Callable<Integer> add = () -> {
                start.await(5, TimeUnit.SECONDS);
                return data(viewer, post(wish)).get("wishUserCount").asInt();
            };
            var futures = List.of(pool.submit(add), pool.submit(add), pool.submit(add), pool.submit(add));
            start.countDown();
            for (var result : futures) assertThat(result.get(10, TimeUnit.SECONDS)).isEqualTo(previousCount + 1);
        } finally {
            pool.shutdownNow();
            db.update("DELETE FROM scenery_wish WHERE spot_id=19 AND user_id=?", viewer);
            db.update("DELETE FROM `user` WHERE id=?", viewer);
        }
    }

    @Test
    void validatesAuthenticationFiltersPaginationSpotAndMonth() throws Exception {
        for (var request : List.of(get(SPOTS), get(SPOTS+"/3"), get(SPOTS+"/3/feed"),
                post(SPOTS+"/3/wish"), delete(SPOTS+"/3/wish"))) {
            mvc.perform(request).andExpect(status().isUnauthorized());
        }
        for (String suffix : List.of("?month=13","?campus=OTHER","?category=OTHER","/0","/3/feed?scope=x",
                "/3/feed?size=51","/3/feed?page=0")) as(2, get(SPOTS+suffix)).andExpect(status().isBadRequest());
        for (var request : List.of(get(SPOTS+"/999"), get(SPOTS+"/999/feed"),
                post(SPOTS+"/999/wish"), delete(SPOTS+"/999/wish"))) as(2, request).andExpect(status().isNotFound());
        for (String body : List.of("[]","{\"targetMonth\":0}","{\"targetMonth\":13}","{\"targetMonth\":1.5}"))
            as(2, post(SPOTS+"/3/wish").content(body)).andExpect(status().isBadRequest());
    }
}
