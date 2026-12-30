package com.momentsync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.notification.NotificationService;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerResponse;

@SpringBootTest(properties = {
        "moment.auth.secret=test-only-fixed-secret-for-auth-integration",
        "moment.auth.issuer=moment-sync-test",
        "LLM_API_KEY="
})
@AutoConfigureMockMvc
@Import(AuthIntegrationTest.AdminEndpointConfiguration.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
class AuthIntegrationTest {
    @Autowired private MockMvc mvc;
    @MockitoSpyBean private NotificationService notifications;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private JwtTokenService tokens;
    @Autowired private JwtEncoder encoder;
    @Autowired private ObjectMapper json;
    @Autowired private BCryptPasswordEncoder passwords;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("APP_TEST_DB_URL",
                "jdbc:h2:mem:auth;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_auth_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_auth_test_* database for integration tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("APP_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("APP_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void initializeDatabase() throws Exception {
        for (String file : new String[]{"schema.sql", "seed.sql"}) {
            String sql = Files.readString("seed.sql".equals(file) ? Path.of("src/test/resources/week1-seed.sql") : Path.of("../database", file))
                    .replaceAll("(?is)CREATE DATABASE.*?;", "")
                    .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) {
                if (!statement.isBlank()) {
                    jdbc.execute(statement);
                }
            }
        }
    }

    @Test
    void reportSubmissionUsesTargetVisibilityAndRejectsDuplicatePendingReports() throws Exception {
        jdbc.update("UPDATE post SET visibility='PRIVATE' WHERE id=2");
        String user = "Bearer " + tokens.issue(2);
        mvc.perform(post("/api/reports").header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"POST\",\"targetId\":\"2\",\"reason\":\"广告\"}"))
                .andExpect(status().isNotFound());
        for (int expected : new int[]{200, 409}) {
            mvc.perform(post("/api/reports").header(HttpHeaders.AUTHORIZATION, user)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"targetType\":\"POST\",\"targetId\":\"1\",\"reason\":\"广告\"}"))
                    .andExpect(status().is(expected));
        }
    }

    @Test
    void commentReportSubmissionSucceedsForAVisiblePublishedComment() throws Exception {
        String user = "Bearer " + tokens.issue(2);
        mvc.perform(post("/api/reports").header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetType\":\"COMMENT\",\"targetId\":\"1\",\"reason\":\"图片待审\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING"));
        mvc.perform(get("/api/admin/reports").param("status", "PENDING").param("targetType", "COMMENT")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokens.issue(1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].targetType").value("COMMENT"))
                .andExpect(jsonPath("$.data.items[0].targetId").value("1"));
    }

    @Test
    void circleReportsHideReporterIdentityAndEnforceCurrentCircleScope() throws Exception {
        jdbc.update("INSERT INTO circle(id,name,owner_id) VALUES (21,'举报圈',2),(22,'外圈',3)");
        jdbc.update("INSERT INTO circle_member(circle_id,user_id,role) VALUES (21,2,'OWNER'),(21,3,'MEMBER'),(22,3,'OWNER')");
        jdbc.update("UPDATE post SET circle_id=21 WHERE id=1");
        jdbc.update("""
                INSERT INTO content_report (id,reporter_id,target_type,target_id,circle_id,reason_category)
                VALUES (51,3,'POST',1,21,'OTHER')
                """);
        String member = "Bearer " + tokens.issue(3);
        String owner = "Bearer " + tokens.issue(2);
        mvc.perform(get("/api/circles/21/reports").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/circles/22/reports").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(get("/api/circles/21/reports").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].id").value("51"))
                .andExpect(jsonPath("$.data.items[0].reporterId").doesNotExist())
                .andExpect(jsonPath("$.data.items[0].reporterNickname").doesNotExist());
        mvc.perform(patch("/api/circles/21/reports/51").header(HttpHeaders.AUTHORIZATION, member)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"REJECT\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(patch("/api/circles/22/reports/51").header(HttpHeaders.AUTHORIZATION, member)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"REMOVE_POST\"}"))
                .andExpect(status().isNotFound());
        jdbc.update("UPDATE post SET circle_id=22 WHERE id=1");
        mvc.perform(get("/api/circles/21/reports").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(patch("/api/circles/21/reports/51").header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"REMOVE_POST\"}"))
                .andExpect(status().isNotFound());
        jdbc.update("UPDATE post SET circle_id=21 WHERE id=1");
        mvc.perform(patch("/api/circles/21/reports/51").header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"REMOVE_POST\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("RESOLVED"));
        mvc.perform(patch("/api/circles/21/reports/51").header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"REMOVE_POST\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(40901));
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.posts.length()").value(0));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void reportHandlingIsSingleUseAndRollsBackIfNotificationCannotBeWritten() throws Exception {
        String admin = "Bearer " + tokens.issue(1);
        String reporter = "Bearer " + tokens.issue(3);
        long reporterUnread = notifications.unreadCount(3);
        long adminUnread = notifications.unreadCount(1);
        jdbc.update("INSERT INTO post(id,user_id,title,content) VALUES (61,2,'举报测试','内容')");
        jdbc.update("""
                INSERT INTO content_report (id,reporter_id,target_type,target_id,reason_category)
                VALUES (61,3,'POST',61,'OTHER'),(62,3,'POST',61,'OTHER')
                """);
        try {
            doThrow(new IllegalStateException("通知写入失败")).when(notifications).send(argThat(command ->
                    command != null && Long.valueOf(61).equals(command.targetId())));
            handleReport(61, admin).andExpect(status().isInternalServerError());
            mvc.perform(get("/api/admin/posts/61").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$.data.status").value("PUBLISHED"));
            mvc.perform(get("/api/admin/reports?status=PENDING").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$.data.total").value(2));
            mvc.perform(get("/api/admin/audit-logs?action=REPORT_RESOLVE").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$.data.total").value(0));

            assertThat(notifications.unreadCount(3)).isEqualTo(reporterUnread);
            var executor = Executors.newFixedThreadPool(2);
            var start = new CountDownLatch(1);
            try {
                var first = executor.submit(() -> {
                    start.await();
                    return handleReport(62, admin).andReturn().getResponse().getStatus();
                });
                var second = executor.submit(() -> {
                    start.await();
                    return handleReport(62, admin).andReturn().getResponse().getStatus();
                });
                start.countDown();
                assertThat(List.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS)))
                        .containsExactlyInAnyOrder(200, 409);
            } finally {
                executor.shutdownNow();
            }
            mvc.perform(get("/api/admin/reports?status=PENDING").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$.data.items[0].id").value("61"));
            mvc.perform(get("/api/admin/audit-logs?action=REPORT_RESOLVE").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$.data.total").value(1))
                    .andExpect(jsonPath("$.data.items[0].targetId").value("62"));
            mvc.perform(get("/api/notifications?category=SYSTEM").header(HttpHeaders.AUTHORIZATION, reporter))
                    .andExpect(jsonPath("$.data.total").value(1))
                    .andExpect(jsonPath("$.data.items[0].targetId").value("62"));
            mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, reporter))
                    .andExpect(jsonPath("$.data.count").value((int) reporterUnread + 1));
            assertThat(notifications.unreadCount(1)).isEqualTo(adminUnread);
        } finally {
            jdbc.update("DELETE FROM notification WHERE target_type='REPORT' AND target_id IN (61,62)");
            jdbc.update("DELETE FROM admin_audit_log WHERE target_type='REPORT' AND target_id IN ('61','62')");
            jdbc.update("DELETE FROM content_report WHERE id IN (61,62)");
            jdbc.update("DELETE FROM post WHERE id=61");
        }
    }

    private ResultActions handleReport(long id, String admin) throws Exception {
        return mvc.perform(patch("/api/admin/reports/{id}", id).header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"OFFLINE\"}"));
    }

    @Test
    void enablingAnAccountRestoresItsUnexpiredTokenAfterDisableBlocksRequests() throws Exception {
        String admin = "Bearer " + tokens.issue(1);
        String user = "Bearer " + tokens.issue(2);
        setPassword("student_a", "student-password");
        mvc.perform(patch("/api/admin/users/2/status").header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"DISABLED\"}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40302));
        login("/api/auth/login", "student_a", "student-password")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40302));
        mvc.perform(patch("/api/admin/users/2/status").header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, user)).andExpect(status().isOk());
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void sensitiveWordChangesTakeEffectAtTheNextContentWrite() throws Exception {
        String admin = "Bearer " + tokens.issue(1);
        String user = "Bearer " + tokens.issue(2);
        String comment = "{\"content\":\"周黎缓存验证词\"}";
        try {
            mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user)
                            .contentType(MediaType.APPLICATION_JSON).content(comment))
                    .andExpect(status().isOk());
            var created = mvc.perform(post("/api/admin/sensitive-words").header(HttpHeaders.AUTHORIZATION, admin)
                            .contentType(MediaType.APPLICATION_JSON).content("{\"word\":\"周黎缓存验证词\"}"))
                    .andExpect(status().isOk()).andReturn();
            String id = json.readTree(created.getResponse().getContentAsString()).path("data").path("id").asText();
            mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user)
                            .contentType(MediaType.APPLICATION_JSON).content(comment))
                    .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value(42201));
            mvc.perform(delete("/api/admin/sensitive-words/{id}", id).header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(status().isOk());
            mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user)
                            .contentType(MediaType.APPLICATION_JSON).content(comment))
                    .andExpect(status().isOk());
        } finally {
            jdbc.update("DELETE FROM comment WHERE content='周黎缓存验证词'");
            jdbc.update("""
                    DELETE FROM admin_audit_log WHERE target_type='SENSITIVE_WORD'
                    AND target_id IN (SELECT CAST(id AS CHAR(64)) FROM sensitive_word WHERE word='周黎缓存验证词')
                    """);
            jdbc.update("DELETE FROM sensitive_word WHERE word='周黎缓存验证词'");
        }
    }

    @Test
    void polishIsUnavailableWithoutAModelKey() throws Exception {
        mvc.perform(post("/api/agent/polish").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokens.issue(2))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"保留原草稿\"}"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value(50301))
                .andExpect(jsonPath("$.message").value("润色暂不可用"));
    }

    @Test
    void onlyCircleManagersCanEditAndOwnerCannotLeave() throws Exception {
        String owner = "Bearer " + tokens.issue(2);
        String user = "Bearer " + tokens.issue(3);
        var created = mvc.perform(post("/api/circles").header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"name":"摄影圈","description":"原简介","category":"摄影"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.memberRole").value("OWNER"))
                .andReturn();
        String path = "/api/circles/" + json.readTree(created.getResponse().getContentAsString())
                .path("data").path("id").asText();
        mvc.perform(post(path + "/members").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.memberRole").value("MEMBER"));
        String edit = """
                {"name":"摄影圈","description":"新简介","category":"摄影"}
                """;
        mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON).content(edit))
                .andExpect(status().isForbidden());
        mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content(edit.replace("新简介", "敏感词测试")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value(42201));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.description").value("原简介"));
        jdbc.update("UPDATE circle_member SET role='MANAGER' WHERE circle_id=? AND user_id=3",
                Long.parseLong(path.substring(path.lastIndexOf('/') + 1)));
        mvc.perform(put(path).header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON).content(edit))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.description").value("新简介"));
        mvc.perform(delete(path + "/members/me")
                        .header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isConflict());
    }

    @Test
    void circlePostManagementRespectsMembershipAndPostVisibility() throws Exception {
        jdbc.update("INSERT INTO circle(id,name,owner_id) VALUES (21,'校园圈',2),(22,'其他圈',3)");
        jdbc.update("INSERT INTO circle_member(circle_id,user_id,role) VALUES (21,2,'OWNER'),(22,3,'OWNER')");
        jdbc.update("UPDATE post SET circle_id=21,visibility='PUBLIC',status='PUBLISHED' WHERE id=1");
        jdbc.update("UPDATE post SET circle_id=21,visibility='PRIVATE',status='PUBLISHED',user_id=3 WHERE id=2");
        jdbc.update("UPDATE post SET circle_id=21,visibility='PUBLIC',status='PUBLISHED',unlock_at='2099-01-01 00:00:00' WHERE id=3");
        String owner = "Bearer " + tokens.issue(2);
        String otherOwner = "Bearer " + tokens.issue(3);
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.posts[0].id").value("1"));
        mvc.perform(delete("/api/circles/21/posts/1").header(HttpHeaders.AUTHORIZATION, otherOwner))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/circles/22/posts/1").header(HttpHeaders.AUTHORIZATION, otherOwner))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/api/circles/21/posts/2").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isNotFound());
        jdbc.update("UPDATE post SET visibility='CONNECTIONS' WHERE id=2");
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES (3,2)");
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.total").value(1));
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES (2,3)");
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.total").value(2));
        jdbc.update("DELETE FROM user_follow WHERE follower_id=2 AND followee_id=3");
        mvc.perform(put("/api/circles/21/posts/1/pin").header(HttpHeaders.AUTHORIZATION, owner)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"pinned\":true}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.posts[0].pinned").value(true));
        mvc.perform(delete("/api/circles/21/posts/1").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isOk());
        mvc.perform(get("/api/circles/21").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(jsonPath("$.data.posts").isEmpty());
        mvc.perform(get("/api/posts/1").header(HttpHeaders.AUTHORIZATION, owner))
                .andExpect(status().isOk());
    }

    @Test
    void publicTopicCountsExcludeRestrictedOfflineAndLockedPosts() throws Exception {
        jdbc.update("INSERT INTO tag(id,name) VALUES (21,'测试话题')");
        jdbc.update("""
                INSERT INTO post(id,user_id,title,content,visibility,status,unlock_at) VALUES
                (21,2,'公开一','正文','PUBLIC','PUBLISHED',NULL),
                (22,2,'公开二','正文','PUBLIC','PUBLISHED','2000-01-01 00:00:00'),
                (23,3,'私密','正文','PRIVATE','PUBLISHED',NULL),
                (24,3,'下架','正文','PUBLIC','OFFLINE',NULL),
                (25,3,'胶囊','正文','PUBLIC','PUBLISHED','2099-01-01 00:00:00')
                """);
        jdbc.update("INSERT INTO post_tag(tag_id,post_id) VALUES (21,21),(21,22),(21,23),(21,24),(21,25)");
        String user = "Bearer " + tokens.issue(3);
        mvc.perform(get("/api/topics").param("keyword", "测试话题").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].postCount").value(2))
                .andExpect(jsonPath("$.data.items[0].participantCount").value(1));
        mvc.perform(get("/api/topics/21").param("pageSize", "1").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.posts.length()").value(1))
                .andExpect(jsonPath("$.data.posts[0].id").value("22"));
        jdbc.update("UPDATE tag SET status='DISABLED' WHERE id=21");
        mvc.perform(get("/api/topics/21").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/topics").param("keyword", "测试话题").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    void adminQueriesOnlyAccountsAndPostsInTheReviewScope() throws Exception {
        jdbc.update("UPDATE `user` SET status = 'DISABLED' WHERE id = 2");
        jdbc.update("UPDATE post SET visibility = 'PRIVATE' WHERE id = 2");
        jdbc.update("UPDATE post SET status = 'OFFLINE' WHERE id = 3");
        jdbc.update("""
                INSERT INTO post (id, user_id, title, content, visibility, status)
                VALUES (4, 3, '已删除印记', '已删除正文', 'PRIVATE', 'DELETED')
                """);
        jdbc.update("INSERT INTO post_media (post_id, media_url) VALUES (2, ?)", "https://example.test/sunset.jpg");
        String admin = "Bearer " + tokens.issue(1);

        mvc.perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(2));

        mvc.perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("keyword", " 小光 ").param("status", "DISABLED").param("pageSize", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value("2"))
                .andExpect(jsonPath("$.data.items[0].status").value("DISABLED"))
                .andExpect(jsonPath("$.data.items[0].length()").value(8))
                .andExpect(jsonPath("$.data.items[0].passwordHash").doesNotExist());

        mvc.perform(get("/api/admin/posts").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(3));

        mvc.perform(get("/api/admin/posts").header(HttpHeaders.AUTHORIZATION, admin)
                        .param("visibility", "PRIVATE").param("status", "PUBLISHED").param("pageSize", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value("2"))
                .andExpect(jsonPath("$.data.items[0].visibility").value("PRIVATE"));

        mvc.perform(get("/api/admin/posts").header(HttpHeaders.AUTHORIZATION, admin).param("status", "OFFLINE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value("3"));

        mvc.perform(get("/api/admin/posts/2").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.visibility").value("PRIVATE"))
                .andExpect(jsonPath("$.data.content").value("运动场旁边的晚霞很漂亮。"))
                .andExpect(jsonPath("$.data.imageUrl").value("https://example.test/sunset.jpg"))
                .andExpect(jsonPath("$.data.author.id").value("3"))
                .andExpect(jsonPath("$.data.tags[0].id").value("2"));

        mvc.perform(get("/api/admin/posts/3").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("OFFLINE"));

        mvc.perform(get("/api/admin/posts/4").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40401));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void onlyAdministratorsCanReadPrivatePostsOrTakeThemOffline() throws Exception {
        jdbc.update("UPDATE post SET visibility = 'PRIVATE' WHERE id = 2");
        String user = "Bearer " + tokens.issue(2);
        String admin = "Bearer " + tokens.issue(1);

        try {
            mvc.perform(get("/api/admin/posts/2"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value(40101));
            mvc.perform(get("/api/admin/posts/2").header(HttpHeaders.AUTHORIZATION, user))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value(40301));
            takeOffline(2, user)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value(40301));

            mvc.perform(get("/api/admin/posts/2").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("PUBLISHED"));
            takeOffline(2, admin)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("OFFLINE"));
            mvc.perform(get("/api/admin/posts/2").header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.visibility").value("PRIVATE"))
                    .andExpect(jsonPath("$.data.status").value("OFFLINE"));
        } finally {
            jdbc.update("UPDATE post SET visibility = 'PUBLIC', status = 'PUBLISHED' WHERE id = 2");
        }
    }

    @Test
    void takingAPostOfflineIsRepeatableAndBlocksPublicSearchAndComments() throws Exception {
        String admin = "Bearer " + tokens.issue(1);
        String user = "Bearer " + tokens.issue(2);
        mvc.perform(get("/api/posts/search").param("keyword", "图书馆").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value("1"));
        mvc.perform(get("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1));

        mvc.perform(patch("/api/admin/posts/1/status").header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"OFFLINE\"}{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));
        mvc.perform(get("/api/admin/posts/1").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"));

        takeOffline(1, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("1"))
                .andExpect(jsonPath("$.data.status").value("OFFLINE"));
        takeOffline(1, admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("OFFLINE"));
        mvc.perform(get("/api/admin/posts/1").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("OFFLINE"));

        mvc.perform(get("/api/posts/search").param("keyword", "图书馆").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(get("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40401));
        mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, user)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"新的留言\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(40401));
    }

    @Test
    void restoringAnOfflinePostDoesNotOpenALockedCapsuleOrChangeVisibility() throws Exception {
        String admin = "Bearer " + tokens.issue(1);
        String viewer = "Bearer " + tokens.issue(2);
        jdbc.update("UPDATE post SET unlock_at='2099-01-01 00:00:00' WHERE id=1");
        jdbc.update("UPDATE post SET visibility='PRIVATE' WHERE id=2");
        for (int id : new int[]{1, 2}) {
            takeOffline(id, admin).andExpect(status().isOk());
            mvc.perform(patch("/api/admin/posts/{id}/status", id).header(HttpHeaders.AUTHORIZATION, admin)
                            .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PUBLISHED\"}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("PUBLISHED"));
            mvc.perform(get("/api/posts/{id}", id).header(HttpHeaders.AUTHORIZATION, viewer))
                    .andExpect(status().is(id == 1 ? 403 : 404));
            mvc.perform(get("/api/posts/{id}/comments", id).header(HttpHeaders.AUTHORIZATION, viewer))
                    .andExpect(status().isNotFound());
        }
        mvc.perform(get("/api/posts/search?keyword=图书馆").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test
    void adminStatisticsCountTheReviewScopeAndStayStableAfterTakeDown() throws Exception {
        jdbc.update("UPDATE `user` SET status = 'DISABLED' WHERE id = 2");
        jdbc.update("UPDATE post SET visibility = 'PRIVATE' WHERE id = 2");
        jdbc.update("UPDATE post SET status = 'OFFLINE' WHERE id = 3");
        jdbc.update("""
                INSERT INTO post (id, user_id, title, content, status)
                VALUES (4, 3, '已删除印记', '已删除正文', 'DELETED')
                """);
        jdbc.update("""
                INSERT INTO comment (post_id, user_id, content, status) VALUES
                (1, 3, '已删除评论', 'DELETED'),
                (3, 3, '下架印记的评论', 'PUBLISHED'),
                (4, 3, '已删除印记的评论', 'PUBLISHED')
                """);
        String admin = "Bearer " + tokens.issue(1);

        expectAdminStatistics(admin);
        takeOffline(1, admin).andExpect(status().isOk());
        expectAdminStatistics(admin);
    }

    private void expectAdminStatistics(String admin) throws Exception {
        mvc.perform(get("/api/admin/statistics").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.userCount").value(2))
                .andExpect(jsonPath("$.data.postCount").value(3))
                .andExpect(jsonPath("$.data.commentCount").value(3));
    }

    private ResultActions takeOffline(long id, String bearer) throws Exception {
        return mvc.perform(patch("/api/admin/posts/{id}/status", id).header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"OFFLINE\"}"));
    }

    @Test
    void healthChecksTheDatabaseWithoutRequiringLogin() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.database").value("UP"));
    }

    @Test
    void anonymousRequestsReceiveTheShared401Response() throws Exception {
        mvc.perform(post("/api/posts/1/comments").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"content":"未登录评论"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.code").value(40101));
    }

    @Test
    void verifiedAccountCanSearchAndPublishesAsTheSignedInAuthor() throws Exception {
        String token = "Bearer " + tokens.issue(2);
        mvc.perform(get("/api/posts/search").param("keyword", "图书馆").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value("1"));

        mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"content":"后端联调评论"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.author.id").value("2"));

        Long author = jdbc.queryForObject("SELECT user_id FROM comment WHERE content = ?", Long.class, "后端联调评论");
        assertThat(author).isEqualTo(2L);
    }

    @Test
    void currentDatabaseRoleControlsAdminAccess() throws Exception {
        mvc.perform(get("/api/admin/test-only").header(HttpHeaders.AUTHORIZATION, "Bearer " + tokens.issue(2)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40301));

        String adminToken = "Bearer " + tokens.issue(1);
        mvc.perform(get("/api/admin/test-only").header(HttpHeaders.AUTHORIZATION, adminToken))
                .andExpect(status().isOk());

        jdbc.update("UPDATE `user` SET role = 'USER' WHERE id = 1");
        mvc.perform(get("/api/admin/test-only").header(HttpHeaders.AUTHORIZATION, adminToken))
                .andExpect(status().isForbidden());
    }

    @Test
    void disabledAccountLosesAccessImmediately() throws Exception {
        String token = "Bearer " + tokens.issue(2);
        jdbc.update("UPDATE `user` SET status = 'DISABLED' WHERE id = 2");
        mvc.perform(get("/api/posts/search").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40302));
    }

    @Test
    void expiredAndMalformedTokensReceiveTheShared401Response() throws Exception {
        JwtClaimsSet expired = JwtClaimsSet.builder().issuer("moment-sync-test").subject("2")
                .issuedAt(Instant.now().minusSeconds(120)).expiresAt(Instant.now().minusSeconds(1)).build();
        String expiredToken = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), expired)).getTokenValue();

        for (String token : new String[]{expiredToken, "invalid"}) {
            mvc.perform(get("/api/posts/search").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value(40101));
        }
    }

    @Test
    void configuredAdminWebOriginCanSendAnAuthorizationHeader() throws Exception {
        mvc.perform(options("/api/admin/users")
                        .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:5173"));
    }

    @Test
    void passwordLoginReturnsTokenAndProfileForTheMiniProgram() throws Exception {
        setPassword("student_a", " a-demo-password ");
        String reply = login("/api/auth/login", " student_a ", " a-demo-password ")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.user.id").value("2"))
                .andExpect(jsonPath("$.data.user.username").value("student_a"))
                .andExpect(jsonPath("$.data.user.nickname").value("小光"))
                .andExpect(jsonPath("$.data.user.role").value("USER"))
                .andExpect(jsonPath("$.data.user.passwordHash").doesNotExist())
                .andReturn().getResponse().getContentAsString();

        String token = json.readTree(reply).path("data").path("token").asText();
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value("2"))
                .andExpect(jsonPath("$.data.role").value("USER"));

        mvc.perform(post("/api/posts/1/comments").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"content":"账号密码登录后的评论"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.author.id").value("2"));
    }

    @Test
    void adminLoginRequiresAnAdminAfterCheckingThePassword() throws Exception {
        setPassword("student_a", "student-password");
        setPassword("admin_demo", "admin-password");
        login("/api/admin/auth/login", "student_a", "incorrect")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(40101));
        login("/api/admin/auth/login", "student_a", "student-password")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40301));

        String reply = login("/api/admin/auth/login", "admin_demo", "admin-password")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role").value("ADMIN"))
                .andReturn().getResponse().getContentAsString();
        String token = json.readTree(reply).path("data").path("token").asText();
        mvc.perform(get("/api/admin/test-only").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void disabledAccountIsReportedOnlyAfterCorrectPassword() throws Exception {
        setPassword("student_a", "student-password");
        String badPassword = login("/api/auth/login", "student_a", "incorrect")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(40101))
                .andReturn().getResponse().getContentAsString();
        String unknownUser = login("/api/auth/login", "missing-user", "student-password")
                .andExpect(status().isUnauthorized())
                .andReturn().getResponse().getContentAsString();
        jdbc.update("UPDATE `user` SET status = 'DISABLED' WHERE username = 'student_a'");
        login("/api/auth/login", "student_a", "student-password")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40302));
        String disabledWrongPassword = login("/api/auth/login", "student_a", "incorrect")
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        assertThat(unknownUser).isEqualTo(badPassword);
        assertThat(disabledWrongPassword).isEqualTo(badPassword);
    }

    @Test
    void invalidLoginPayloadsUseTheShared400Response() throws Exception {
        for (String body : new String[]{"{", "{}", "{\"username\":\"student_a\",\"password\":\" \"}"}) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(40001));
        }
        login("/api/auth/login", "student_a", "长".repeat(25))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40001));
    }

    @Test
    void bothLoginEndpointsRejectNonStringCredentialsAndUnsupportedMediaTypes() throws Exception {
        for (String path : new String[]{"/api/auth/login", "/api/admin/auth/login"}) {
            for (String body : new String[]{
                    json.writeValueAsString(Map.of("username", "student_a", "password", 12345678)),
                    json.writeValueAsString(Map.of("username", true, "password", "demo-password"))
            }) {
                mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body))
                        .andExpect(status().isBadRequest())
                        .andExpect(jsonPath("$.code").value(40001));
            }

            mvc.perform(post(path).contentType(MediaType.TEXT_PLAIN).content("""
                            {"username":"student_a","password":"demo-password"}
                            """))
                    .andExpect(status().isUnsupportedMediaType())
                    .andExpect(jsonPath("$.code").value(41501))
                    .andExpect(jsonPath("$.data").isEmpty());
        }
    }

    @Test
    void loginAcceptsCorrectCredentialsWhenTheClientStillHasAnInvalidToken() throws Exception {
        setPassword("student_a", "student-password");
        mvc.perform(post("/api/auth/login").header(HttpHeaders.AUTHORIZATION, "Bearer stale-token")
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"username":"student_a","password":"student-password"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.id").value("2"));
    }

    @Test
    void currentUserRequiresAValidSession() throws Exception {
        mvc.perform(get("/api/users/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(40101));
        String token = tokens.issue(2);
        jdbc.update("UPDATE `user` SET status = 'DISABLED' WHERE username = 'student_a'");
        mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40302));
    }

    private ResultActions login(String path, String username, String password) throws Exception {
        String body = json.writeValueAsString(Map.of("username", username, "password", password));
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void setPassword(String username, String password) {
        jdbc.update("UPDATE `user` SET password_hash = ? WHERE username = ?", passwords.encode(password), username);
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class AdminEndpointConfiguration {
        @Bean
        RouterFunction<ServerResponse> testAdminEndpoint() {
            return RouterFunctions.route().GET("/api/admin/test-only", request -> ServerResponse.ok().build()).build();
        }
    }
}
