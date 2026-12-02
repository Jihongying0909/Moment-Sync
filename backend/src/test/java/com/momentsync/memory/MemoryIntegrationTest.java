package com.momentsync.memory;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.momentsync.auth.JwtTokenService;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.*;
import java.time.*;
import java.util.*;

import javax.imageio.ImageIO;

@SpringBootTest(
        properties = {
            "moment.auth.secret=memory-integration-test-secret-long-enough",
            "app.capsules.notify-initial-delay-ms=3600000"
        })
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
class MemoryIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    @Autowired JwtTokenService tokens;
    @Autowired CapsuleNotifier notifier;
    @Autowired com.momentsync.agent.AgentSearch agentSearch;
    @Autowired com.momentsync.agent.AgentRecommendation agentRecommendation;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry r) {
        String url =
                System.getenv()
                        .getOrDefault(
                                "MEMORY_TEST_DB_URL",
                                "jdbc:h2:mem:week2memory;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:")
                && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_memory_[a-zA-Z0-9_]+"))
            throw new IllegalArgumentException("仅允许独立记忆馆测试库");
        r.add("spring.datasource.url", () -> url);
        r.add(
                "spring.datasource.username",
                () -> System.getenv().getOrDefault("MEMORY_TEST_DB_USER", "sa"));
        r.add("spring.datasource.password", () -> "");
        r.add(
                "moment.media.directory",
                () -> System.getProperty("java.io.tmpdir") + "/moment-memory-tests");
    }

    @BeforeAll
    void schema() throws Exception {
        for (String file : List.of("schema.sql", "seed.sql")) {
            String sql =
                    Files.readString(Path.of("../database", file))
                            .replaceAll("(?is)CREATE DATABASE.*?;", "")
                            .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) db.execute(statement);
        }
    }

    ResultActions as(long user, MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(
                req.header("Authorization", "Bearer " + tokens.issue(user))
                        .contentType("application/json"));
    }

    JsonNode data(ResultActions r) throws Exception {
        return json.readTree(
                        r.andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data");
    }

    String create(long user, String extra) throws Exception {
        return data(as(
                        user,
                        post("/api/posts")
                                .content("{\"title\":\"回忆\",\"content\":\"我们的故事\"" + extra + "}")))
                .path("id")
                .asText();
    }

    String image(long user) throws Exception {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", out);
        return data(mvc.perform(
                        multipart("/api/files/images")
                                .file(
                                        new MockMultipartFile(
                                                "file",
                                                "image.png",
                                                "image/png",
                                                out.toByteArray()))
                                .param("purpose", "POST")
                                .header("Authorization", "Bearer " + tokens.issue(user))))
                .path("imageUrl")
                .asText();
    }

    String local(String url) {
        return url.substring(url.indexOf("/api/"));
    }

    @Test
    void protectedImageRevokesTicketsAndCannotBeStolen() throws Exception {
        String url = image(2);
        mvc.perform(get(local(url))).andExpect(status().isOk());
        String id =
                create(
                        2,
                        ",\"visibility\":\"CONNECTIONS\",\"imageUrl\":"
                                + json.writeValueAsString(url));
        db.update(
                "INSERT INTO user_follow(follower_id,followee_id) SELECT 3,2 WHERE NOT"
                    + " EXISTS(SELECT 1 FROM user_follow WHERE follower_id=3 AND followee_id=2)");
        String signed = data(as(3, get("/api/posts/" + id))).path("imageUrl").asText();
        mvc.perform(get(local(signed))).andExpect(status().isOk());
        String name = java.net.URI.create(url).getPath().replaceAll(".*/", "");
        mvc.perform(get("/api/files/images/" + name)).andExpect(status().isNotFound());
        as(
                        3,
                        post("/api/posts")
                                .content(
                                        "{\"title\":\"盗用\",\"content\":\"测试\",\"imageUrl\":"
                                                + json.writeValueAsString(url)
                                                + "}"))
                .andExpect(status().isForbidden());
        db.update("DELETE FROM user_follow WHERE follower_id=3 AND followee_id=2");
        db.update(
                "DELETE FROM friendship WHERE (user_id=2 AND friend_id=3) OR (user_id=3 AND"
                        + " friend_id=2)");
        mvc.perform(get(local(signed))).andExpect(status().isNotFound());
        as(3, get("/api/posts/" + id)).andExpect(status().isNotFound());
        String owner = data(as(2, get("/api/posts/" + id))).path("imageUrl").asText();
        db.update("UPDATE `user` SET credential_version=credential_version+1 WHERE id=2");
        mvc.perform(get(local(owner))).andExpect(status().isNotFound());
    }

    @Test
    void legacyLocalImageSurvivesUpgradeAndEditWithoutPublicAccess() throws Exception {
        String upload = image(2);
        String id =
                create(
                        2,
                        ",\"visibility\":\"PRIVATE\",\"imageUrl\":"
                                + json.writeValueAsString(upload));
        String source =
                db.queryForObject(
                        "SELECT media_url FROM post_media WHERE post_id=?", String.class, id);
        db.update("DELETE FROM media_asset WHERE source_url=?", source);
        String signed = data(as(2, get("/api/posts/" + id))).path("imageUrl").asText();
        mvc.perform(get(local(signed))).andExpect(status().isOk());
        mvc.perform(get(local(source))).andExpect(status().isNotFound());
        as(
                        2,
                        put("/api/posts/" + id)
                                .content(
                                        "{\"title\":\"迁移后修改\",\"content\":\"仍保留旧图\",\"visibility\":\"PRIVATE\",\"imageUrl\":"
                                                + json.writeValueAsString(signed)
                                                + "}"))
                .andExpect(status().isOk());
        assertThat(
                        db.queryForObject(
                                "SELECT media_url FROM post_media WHERE post_id=?",
                                String.class,
                                id))
                .isEqualTo(source);
    }

    @Test
    void capsuleHidesEvenOwnerAndNotifiesOnce() throws Exception {
        String preview = image(2);
        String future = LocalDateTime.now(MemoryClock.ZONE).plusDays(2).withNano(0).toString();
        String id =
                create(
                        2,
                        ",\"eventDate\":\"2020-01-01\",\"unlockAt\":\""
                                + future
                                + "\",\"imageUrl\":"
                                + json.writeValueAsString(preview));
        as(2, get("/api/posts/" + id))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40303));
        mvc.perform(get(local(preview))).andExpect(status().isNotFound());
        JsonNode capsules = data(as(2, get("/api/memories/capsules")));
        JsonNode capsule =
                java.util.stream.StreamSupport.stream(capsules.spliterator(), false)
                        .filter(c -> c.path("id").asText().equals(id))
                        .findFirst()
                        .orElseThrow();
        assertThat(capsule.has("content")).isFalse();
        assertThat(capsule.has("media")).isFalse();
        assertThat(capsule.path("locked").asBoolean()).isTrue();
        as(
                        2,
                        post("/api/stories")
                                .content(
                                        "{\"title\":\"绕过胶囊\",\"coverUrl\":"
                                                + json.writeValueAsString(preview)
                                                + "}"))
                .andExpect(status().isForbidden());
        as(2, put("/api/posts/" + id).content("{\"title\":\"改写\",\"content\":\"越权\"}"))
                .andExpect(status().isForbidden());
        db.update(
                "UPDATE post SET unlock_at=? WHERE id=?",
                LocalDateTime.now(MemoryClock.ZONE).minusSeconds(5),
                id);
        as(2, get("/api/posts/" + id)).andExpect(status().isOk());
        notifier.notifyDue();
        notifier.notifyDue();
        assertThat(
                        db.queryForObject(
                                "SELECT COUNT(*) FROM notification WHERE target_id=? AND"
                                        + " type='CAPSULE_UNLOCKED'",
                                Long.class,
                                id))
                .isEqualTo(1);
    }

    @Test
    void storyCollaboratorCannotManageOrExposePrivatePostsAndLosesWriteOnUnfriend()
            throws Exception {
        db.update(
                "DELETE FROM friendship WHERE (user_id=2 AND friend_id=3) OR (user_id=3 AND"
                        + " friend_id=2)");
        db.update("INSERT INTO friendship(user_id,friend_id) VALUES(2,3),(3,2)");
        String privateId = create(2, ",\"visibility\":\"PRIVATE\"");
        String publicId = create(3, "");
        String id =
                data(as(
                                2,
                                post("/api/stories")
                                        .content(
                                                "{\"title\":\"共建\",\"visibility\":\"PRIVATE\",\"postIds\":[\""
                                                        + privateId
                                                        + "\"],\"collaboratorIds\":[\"3\"]}")))
                        .path("id")
                        .asText();
        as(3, get("/api/stories/" + id))
                .andExpect(jsonPath("$.data.posts.length()").value(0))
                .andExpect(jsonPath("$.data.canEdit").value(false))
                .andExpect(jsonPath("$.data.canEditPosts").value(true));
        as(3, put("/api/stories/" + id).content("{\"title\":\"越权\"}"))
                .andExpect(status().isForbidden());
        as(3, post("/api/stories/" + id + "/posts").content("{\"postId\":\"" + publicId + "\"}"))
                .andExpect(status().isOk());
        db.update("DELETE FROM friendship WHERE user_id=2 AND friend_id=3");
        as(3, get("/api/stories/" + id)).andExpect(status().isNotFound());
        as(3, delete("/api/stories/" + id + "/posts").content("{\"postId\":\"" + publicId + "\"}"))
                .andExpect(status().isForbidden());
        as(2, delete("/api/stories/" + id)).andExpect(status().isOk());
        as(2, get("/api/stories/" + id)).andExpect(status().isNotFound());
        String cover = image(2);
        String publicStory =
                data(as(
                                2,
                                post("/api/stories")
                                        .content(
                                                "{\"title\":\"公开故事\",\"coverUrl\":"
                                                        + json.writeValueAsString(cover)
                                                        + "}")))
                        .path("id")
                        .asText();
        String coverTicket =
                data(as(3, get("/api/stories/" + publicStory))).path("coverUrl").asText();
        String source =
                db.queryForObject(
                        "SELECT cover_url FROM story_collection WHERE id=?",
                        String.class,
                        publicStory);
        mvc.perform(get(local(source))).andExpect(status().isOk());
        db.update("UPDATE `user` SET status='DISABLED' WHERE id=2");
        mvc.perform(get(local(source))).andExpect(status().isNotFound());
        mvc.perform(get(local(coverTicket))).andExpect(status().isNotFound());
    }

    @Test
    void timelineAndAnnualUseEventDateAndExcludeLockedHiddenAndDeleted() throws Exception {
        db.update("UPDATE post SET status='DELETED' WHERE user_id=2");
        create(
                2,
                ",\"eventDate\":\"2020-05-06\",\"mood\":\"开心\",\"campusLocation\":\"图书馆\",\"tagIds\":[\"2\"]");
        String fallback = create(2, "");
        db.update("UPDATE post SET created_at='2020-05-07 12:00:00' WHERE id=?", fallback);
        create(2, ",\"eventDate\":\"2020-05-06\",\"unlockAt\":\"2099-01-01 00:00:00\"");
        as(2, get("/api/memories/timeline?year=2020&month=5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(2));
        as(2, get("/api/memories/timeline?year=2020&month=5&day=6"))
                .andExpect(jsonPath("$.data.total").value(1));
        as(2, get("/api/memories/timeline?year=2020&month=2&day=30"))
                .andExpect(status().isBadRequest());
        as(2, get("/api/memories/annual-report?year=2020"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.postCount").value(2))
                .andExpect(jsonPath("$.data.activeDays").value(2));
    }

    @Test
    void onThisDayExcludesCurrentYearAndPublicMediaCannotBecomeSecretCapsule() throws Exception {
        db.update("UPDATE post SET status='DELETED' WHERE user_id=2");
        var today = LocalDate.now(MemoryClock.ZONE);
        create(2, ",\"eventDate\":\"" + today.minusYears(1) + "\"");
        create(2, ",\"eventDate\":\"" + today + "\"");
        as(2, get("/api/memories/timeline"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.onThisDay.length()").value(1));
        String url = image(2);
        create(2, ",\"imageUrl\":" + json.writeValueAsString(url));
        as(
                        2,
                        post("/api/posts")
                                .content(
                                        "{\"title\":\"胶囊\",\"content\":\"正文\",\"eventDate\":\"2020-01-01\",\"unlockAt\":\"2099-01-01"
                                            + " 00:00:00\",\"imageUrl\":"
                                                + json.writeValueAsString(url)
                                                + "}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void agentDiscoveryUsesCurrentVisibilityAndDraftIsOnlySavedByExplicitPost() throws Exception {
        String id = create(2, ",\"visibility\":\"PRIVATE\"");
        var c =
                new com.momentsync.agent.AgentSearch.Criteria(
                        "回忆", true, null, null, null, null, null, null, null, null, null, null);
        assertThat(agentSearch.find(2, c, 10)).contains(Long.parseLong(id));
        assertThat(agentSearch.find(3, c, 10)).doesNotContain(Long.parseLong(id));
        int count = db.queryForObject("SELECT COUNT(*) FROM story_collection", Integer.class);
        agentRecommendation.find(2, 10);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM story_collection", Integer.class))
                .isEqualTo(count);
        as(
                        2,
                        post("/api/stories")
                                .content(
                                        "{\"title\":\"确认草稿\",\"visibility\":\"PRIVATE\",\"postIds\":[\""
                                                + id
                                                + "\"]}"))
                .andExpect(status().isOk());
        assertThat(db.queryForObject("SELECT COUNT(*) FROM story_collection", Integer.class))
                .isEqualTo(count + 1);
    }

    @Test
    void editsDeletesAndRejectsMediaAndDates() throws Exception {
        String id = create(2, "");
        as(3, put("/api/posts/" + id).content("{\"title\":\"测试\",\"content\":\"测试\"}"))
                .andExpect(status().isForbidden());
        as(
                        2,
                        put("/api/posts/" + id)
                                .content(
                                        "{\"title\":\"已改\",\"content\":\"新正文\",\"visibility\":\"PRIVATE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("已改"));
        as(3, get("/api/posts/" + id)).andExpect(status().isNotFound());
        as(2, delete("/api/posts/" + id)).andExpect(status().isOk());
        as(2, get("/api/posts/" + id)).andExpect(status().isNotFound());
        as(
                        2,
                        post("/api/posts")
                                .content(
                                        "{\"title\":\"测试\",\"content\":\"测试\",\"eventDate\":\"2099-01-01\"}"))
                .andExpect(status().isBadRequest());
        as(
                        2,
                        post("/api/posts")
                                .content(
                                        "{\"title\":\"测试\",\"content\":\"测试\",\"visibility\":\"PRIVATE\",\"imageUrl\":\"https://external.test/a.jpg\"}"))
                .andExpect(status().isBadRequest());
    }
}
