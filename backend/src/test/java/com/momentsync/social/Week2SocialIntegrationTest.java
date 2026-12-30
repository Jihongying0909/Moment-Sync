package com.momentsync.social;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.*;

@SpringBootTest(properties = "moment.auth.secret=week-two-social-integration-test-only-secret")
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
class Week2SocialIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JwtTokenService tokens;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;

    @org.springframework.test.context.DynamicPropertySource
    static void database(org.springframework.test.context.DynamicPropertyRegistry settings) {
        String url =
                System.getenv()
                        .getOrDefault(
                                "SOCIAL_TEST_DB_URL",
                                "jdbc:h2:mem:week2social;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:")
                && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_social_[a-zA-Z0-9_]+"))
            throw new IllegalArgumentException("请使用独立的 moment_week2_test_social_* 测试库");
        settings.add("spring.datasource.url", () -> url);
        settings.add(
                "spring.datasource.username",
                () -> System.getenv().getOrDefault("SOCIAL_TEST_DB_USER", "sa"));
        settings.add(
                "spring.datasource.password",
                () -> System.getenv().getOrDefault("SOCIAL_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void schema() throws Exception {
        for (String file : new String[] {"schema.sql", "seed.sql"}) {
            String sql =
                    Files.readString(Path.of("../database", file))
                            .replaceAll("(?is)CREATE DATABASE.*?;", "")
                            .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) db.execute(statement);
        }
    }

    ResultActions as(int user, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(
                request.header("Authorization", "Bearer " + tokens.issue(user))
                        .contentType("application/json"));
    }

    @Test
    void rejectsLossyNumericConversions() throws Exception {
        as(3, post("/api/posts/1/reactions").content("{\"type\":0}"))
                .andExpect(status().isBadRequest());
        as(3, post("/api/posts/1/comments").content("{\"content\":\"回复\",\"parentId\":1.5}"))
                .andExpect(status().isBadRequest());
        as(3, post("/api/buddies").content("{\"title\":\"自习\",\"capacity\":2.5}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void acceptsLastDatabaseDayAndRejectsUnsupportedYears() throws Exception {
        as(2, get("/api/posts/search?publishedTo=9999-12-31"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items").isNotEmpty());
        as(2, get("/api/posts/search?eventFrom=0001-01-01")).andExpect(status().isBadRequest());
        as(2, post("/api/buddies").content("{\"title\":\"自习\",\"activityTime\":\"0001-01-01 12:00\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void editsRatingsAndFiltersHiddenFavorites() throws Exception {
        for (int score : new int[] {3, 3, 4}) {
            as(3, put("/api/posts/1/rating").content("{\"score\":" + score + "}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.ratingCount").value(1))
                    .andExpect(jsonPath("$.data.ratingAvg").value(score));
        }
        as(3, put("/api/posts/1/rating").content("{\"score\":2.5}"))
                .andExpect(status().isBadRequest());
        assertThat(
                        db.queryForObject(
                                "SELECT COUNT(*) FROM notification WHERE type='RATING'",
                                Integer.class))
                .isEqualTo(2);
        as(3, post("/api/posts/1/reactions").content("{\"type\":\"WARM\"}"))
                .andExpect(status().isOk());
        as(3, delete("/api/posts/1/reactions?type=WARM")).andExpect(status().isOk());
        as(3, get("/api/memories/favorites")).andExpect(jsonPath("$.data.items[0].id").value("1"));
        db.update("UPDATE post SET visibility='PRIVATE' WHERE id=1");
        as(3, get("/api/memories/favorites")).andExpect(jsonPath("$.data.total").value(0));
        as(3, post("/api/posts/1/reactions").content("{\"type\":\"CHEER\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void repliesIncludeParentAuthorAcrossPagesUntilParentIsDeleted() throws Exception {
        as(2, post("/api/posts/1/comments").content("{\"content\":\"跨页回复\",\"parentId\":\"1\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.replyToUserId").value("3"))
                .andExpect(jsonPath("$.data.replyToName").value("小频"));
        String firstPage = "/api/posts/1/comments?pageSize=1";
        as(3, get(firstPage))
                .andExpect(jsonPath("$.data.items[0].content").value("跨页回复"))
                .andExpect(jsonPath("$.data.items[0].replyToUserId").value("3"))
                .andExpect(jsonPath("$.data.items[0].replyToName").value("小频"));

        as(3, delete("/api/comments/1")).andExpect(status().isOk());
        as(2, get(firstPage))
                .andExpect(jsonPath("$.data.items[0].parentId").value("1"))
                .andExpect(jsonPath("$.data.items[0].replyToUserId").doesNotExist())
                .andExpect(jsonPath("$.data.items[0].replyToName").doesNotExist());
    }

    @Test
    void commentAndReplyNotificationsOpenThePostForTheirRespectiveRecipients() throws Exception {
        var comment = as(3, post("/api/posts/3/comments").content("{\"content\":\"新的评论\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.replyToName").doesNotExist())
                .andReturn();
        String parent = json.readTree(comment.getResponse().getContentAsByteArray()).at("/data/id").asText();
        assertThat(parent).isNotEqualTo("3");
        String inbox = "/api/notifications?category=COMMENT";
        as(2, get(inbox))
                .andExpect(jsonPath("$.data.items[0].type").value("COMMENT"))
                .andExpect(jsonPath("$.data.items[0].targetType").value("POST"))
                .andExpect(jsonPath("$.data.items[0].targetId").value("3"));
        as(2, post("/api/posts/3/comments").content(
                json.writeValueAsString(java.util.Map.of("content", "新的回复", "parentId", parent))))
                .andExpect(status().isOk());
        as(3, get(inbox))
                .andExpect(jsonPath("$.data.items[0].type").value("REPLY"))
                .andExpect(jsonPath("$.data.items[0].targetType").value("POST"))
                .andExpect(jsonPath("$.data.items[0].targetId").value("3"));
        db.update("UPDATE post SET status='OFFLINE' WHERE id=3");
        as(3, get("/api/posts/3")).andExpect(status().isNotFound());
    }

    @Test
    void repliesAreScopedAndDeletedByAuthor() throws Exception {
        var result =
                as(
                                2,
                                post("/api/posts/1/comments")
                                        .content("{\"content\":\"收到\",\"parentId\":\"1\"}"))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.parentId").value("1"))
                        .andReturn();
        String id =
                json.readTree(result.getResponse().getContentAsByteArray()).at("/data/id").asText();
        as(3, post("/api/posts/2/comments").content("{\"content\":\"收到\",\"parentId\":\"1\"}"))
                .andExpect(status().isBadRequest());
        as(3, delete("/api/comments/" + id)).andExpect(status().isNotFound());
        as(2, delete("/api/comments/" + id)).andExpect(status().isOk());
        assertThat(db.queryForObject("SELECT status FROM comment WHERE id=?", String.class, id))
                .isEqualTo("DELETED");
    }

    @Test
    void searchAndFeedsShareVisibility() throws Exception {
        db.update("UPDATE post SET visibility='CONNECTIONS' WHERE id=2");
        var path =
                "/api/posts/search?topicId=2&authorId=3&campusLocation=运动场&eventFrom=2026-11-26&eventTo=2026-11-26&sort=rating";
        as(2, get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1));
        as(1, get(path)).andExpect(jsonPath("$.data.total").value(0));
        for (String tab : new String[] {"latest", "similar", "friends", "following", "circle", "hot"})
            as(2, get("/api/posts?tab=" + tab))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.items").isNotEmpty());
        as(2, get("/api/social/similar-users"))
                .andExpect(jsonPath("$.data.items[0].userId").value("3"));
        as(2, get("/api/social/dual-timeline/3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.events").isNotEmpty());
        as(1, get("/api/social/dual-timeline/3")).andExpect(status().isForbidden());
        db.update("UPDATE post SET campus_location='图书馆',visibility='PUBLIC' WHERE id=2");
        as(2, get("/api/social/resonances"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isNotEmpty());
        as(2, get("/api/posts/5")).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40303));
    }

    @Test
    void resonanceMembersMatchTheCardAndRecheckVisibility() throws Exception {
        db.update("UPDATE post SET campus_location='图书馆',event_date=NULL,created_at='2026-11-26 19:00:00' WHERE id=2");
        db.update("UPDATE post SET event_date='2026-11-26',unlock_at='2099-01-01 00:00:00' WHERE id=5");
        var location = "/api/social/resonances/posts?kind=LOCATION&label=图书馆&eventDay=2026-11-26";
        as(2, get(location + "&pageSize=1&page=2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value("1"));
        var topic = "/api/social/resonances/posts?kind=TOPIC&label=校园生活&eventDay=2026-11-26";
        as(2, get(topic)).andExpect(jsonPath("$.data.total").value(2));
        db.update("UPDATE post SET visibility='PRIVATE' WHERE id=2");
        as(3, get(location)).andExpect(jsonPath("$.data.total").value(1));
        as(3, get(topic)).andExpect(jsonPath("$.data.items[0].id").value("4"))
                .andExpect(jsonPath("$.data.total").value(1));
        as(2, get(topic.replace("11-26", "11-27"))).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test
    void similarityUsesOnlyPublicSignalsAndExplainsEachWeight() throws Exception {
        db.update("DELETE FROM user_interest_tag");
        db.update("UPDATE post SET visibility='PRIVATE'");
        db.update("DELETE FROM circle_member");
        db.update("INSERT INTO user_interest_tag(user_id,tag_id) VALUES(2,1),(3,1)");
        as(2, get("/api/users/3/profile"))
                .andExpect(jsonPath("$.data.similarityPercent").value(40))
                .andExpect(jsonPath("$.data.common.TAG[0]").value("学习"));
        db.update("INSERT INTO circle_member(circle_id,user_id) VALUES(1,2),(1,3)");
        as(2, get("/api/social/similar-users"))
                .andExpect(jsonPath("$.data.items[0].similarityPercent").value(70));
        db.update("DELETE FROM post_tag");
        db.update("DELETE FROM post_reaction");
        db.update("DELETE FROM comment WHERE parent_id IS NOT NULL");
        db.update("DELETE FROM comment");
        db.update("UPDATE post SET visibility='PUBLIC',campus_location='图书馆' WHERE id IN (1,2)");
        as(2, get("/api/users/3/profile"))
                .andExpect(jsonPath("$.data.similarityPercent").value(90));
        db.update(
                "INSERT INTO post_reaction(post_id,user_id,reaction_type)"
                    + " VALUES(1,2,'CHEER'),(1,3,'WARM')");
        as(2, get("/api/users/3/profile"))
                .andExpect(jsonPath("$.data.similarityPercent").value(100));
    }

    @Test
    void recruitSignUpLeaveMessageAndOpenChat() throws Exception {
        var result =
                as(2, post("/api/buddies").content("{\"title\":\"一起自习\",\"capacity\":2}"))
                        .andExpect(status().isOk())
                        .andReturn();
        String path =
                "/api/buddies/"
                        + json.readTree(result.getResponse().getContentAsByteArray())
                                .at("/data/id")
                                .asText();
        as(3, post(path + "/signups").content("{\"message\":\"准时到\"}")).andExpect(status().isOk());
        as(3, post(path + "/signup")).andExpect(status().isOk());
        as(1, post(path + "/signup")).andExpect(status().isBadRequest());
        as(3, get(path))
                .andExpect(jsonPath("$.data.joined").value(true))
                .andExpect(jsonPath("$.data.signupCount").value(2));
        as(3, post(path + "/messages").content("{\"content\":\"在哪集合？\"}"))
                .andExpect(status().isOk());
        as(2, get(path + "/messages")).andExpect(jsonPath("$.data[0].userId").value("3"));
        as(3, post(path + "/direct"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.type").value("DIRECT"));
        as(3, post(path + "/group")).andExpect(status().isForbidden());
        as(2, post(path + "/group"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversationId").isString());
        // Joined partner can now enter the existing study group chat too
        as(3, post(path + "/group"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversationId").isString());
    }

    @Test
    void buddyCheckinStreakLeaderboardPulseAndRichSocialCards() throws Exception {
        var created =
                as(
                                2,
                                post("/api/buddies")
                                        .content(
                                                "{\"title\":\"图书馆共读打卡\",\"category\":\"READING\","
                                                    + "\"campusLocation\":\"汇典楼图书馆\",\"capacity\":4,"
                                                    + "\"targetDays\":7,\"dailyMinutes\":50}"))
                        .andExpect(status().isOk())
                        .andReturn();
        String buddyId =
                json.readTree(created.getResponse().getContentAsByteArray())
                        .at("/data/id")
                        .asText();
        String path = "/api/buddies/" + buddyId;

        // Non-member cannot check in before signing up
        as(3, post(path + "/checkins").content("{\"content\":\"未报名打卡\",\"focusMinutes\":30}"))
                .andExpect(status().isForbidden());

        // Sign up user 3 and submit photo check-ins for both user 2 and user 3
        as(3, post(path + "/signups").content("{\"message\":\"一起读书！\"}")).andExpect(status().isOk());
        as(
                        2,
                        post(path + "/checkins")
                                .content(
                                        "{\"content\":\"读完《乡土中国》前三章并摘录笔记\","
                                            + "\"imageUrl\":\"/uploads/scenery/buddy-photo-01.webp\","
                                            + "\"focusMinutes\":55,\"syncToPost\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.streakDays").value(1))
                .andExpect(jsonPath("$.data.postId").isString());

        as(
                        3,
                        post(path + "/checkins")
                                .content(
                                        "{\"content\":\"傍晚窗边阅读打卡 45 分钟\","
                                            + "\"imageUrl\":\"/uploads/scenery/buddy-photo-02.webp\","
                                            + "\"focusMinutes\":45,\"syncToPost\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.checkinCount").value(2))
                .andExpect(jsonPath("$.data.totalFocusMinutes").value(100));

        as(3, get(path))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.checkedInToday").value(true))
                .andExpect(jsonPath("$.data.checkinCount").value(2))
                .andExpect(jsonPath("$.data.totalFocusMinutes").value(100))
                .andExpect(jsonPath("$.data.leaderboard.length()").value(2))
                .andExpect(jsonPath("$.data.checkins.length()").value(2));

        as(2, get("/api/buddies/pulse"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeRooms").isNumber())
                .andExpect(jsonPath("$.data.totalCheckins").value(2))
                .andExpect(jsonPath("$.data.spotlights").isArray());

        as(2, get("/api/circles"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].memberAvatars").isArray())
                .andExpect(jsonPath("$.data.items[0].recentPhotos").isArray());

        as(2, get("/api/topics"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].previewPhotos").isArray())
                .andExpect(jsonPath("$.data.items[0].recentAuthors").isArray());

        as(2, get("/api/social/similar-users"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].recentPhotos").isArray());
    }

    @Test
    void createBuddyWithOptionalGroupChatAndSupportLeaveAndClose() throws Exception {
        var created =
                as(
                                2,
                                post("/api/buddies")
                                        .content(
                                                "{\"title\":\"晨读打卡小队\",\"category\":\"READING\","
                                                    + "\"capacity\":5,\"createGroupChat\":true,"
                                                    + "\"groupChatName\":\"晨读共学打卡群\"}"))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.hasGroupChat").value(true))
                        .andExpect(jsonPath("$.data.conversationId").isString())
                        .andReturn();
        String buddyId =
                json.readTree(created.getResponse().getContentAsByteArray())
                        .at("/data/id")
                        .asText();
        String path = "/api/buddies/" + buddyId;

        // User 3 joins -> automatically enters the check-in group chat
        as(3, post(path + "/signups").content("{\"message\":\"报名晨读\"}"))
                .andExpect(status().isOk());
        as(3, post(path + "/group"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.conversationId").isString());

        // User 3 leaves check-in -> joined becomes false & signupCount drops back to 1
        as(3, delete(path + "/signups/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.joined").value(false));
        as(3, get(path))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.joined").value(false))
                .andExpect(jsonPath("$.data.signupCount").value(1));

        // Owner closes the check-in project
        as(3, delete(path)).andExpect(status().isForbidden());
        as(2, delete(path)).andExpect(status().isOk());
        as(2, get(path)).andExpect(status().isNotFound());
    }
}
