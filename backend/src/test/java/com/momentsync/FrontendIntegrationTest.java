package com.momentsync;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 前后端联调：用真实 HTTP（随机端口）按小程序 client.js 的请求契约调用后端，
 * 验证首页卡片留言预览、收藏点赞、留言回复三条链路能端到端跑通。
 * 默认 H2，不接触团队 MySQL。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "moment.auth.secret=test-only-frontend-integration-secret-32bytes",
    "spring.datasource.url=jdbc:h2:mem:frontendlink;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password="
})
class FrontendIntegrationTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;

    HttpClient http = HttpClient.newHttpClient();
    String base;
    String auth2;   // 小光 user 2（印记作者）
    String auth3;   // 小频 user 3（评论者）

    @BeforeEach
    void setUp() throws Exception {
        base = "http://127.0.0.1:" + port + "/api";
        String schema = Files.readString(Path.of("../database/schema.sql"))
                .replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
        for (String statement : schema.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        for (String table : new String[]{
                "notification", "admin_audit_log", "content_report", "chat_message", "chat_member", "chat_conversation",
                "buddy_signup", "buddy_post", "story_post", "story_collaborator", "story_collection",
                "friend_request", "friendship", "user_follow", "post_reaction", "post_rating",
                "comment", "post_tag", "post_media", "post", "circle_member", "circle",
                "user_interest_tag", "tag", "`user`"})
            jdbc.update("DELETE FROM " + table);
        String seed = Files.readString(Path.of("src/test/resources/week1-seed.sql"))
                .replaceAll("(?im)^USE .*?;", "");
        for (String statement : seed.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        auth2 = "Bearer " + tokens.issue(2);
        auth3 = "Bearer " + tokens.issue(3);
    }

    JsonNode call(String method, String path, String token, String body) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create(base + path))
                .header("Content-Type", "application/json")
                .timeout(java.time.Duration.ofSeconds(10));
        if (token != null) builder.header("Authorization", token);
        builder.method(method, body == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body));
        HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(path + " -> " + response.body()).isBetween(200, 299);
        JsonNode envelope = json.readTree(response.body());
        assertThat(envelope.path("code").asInt()).as(response.body()).isEqualTo(0);
        return envelope.path("data");
    }

    @Test
    void homeFeedAndCommentPreviewUseTheRealContract() throws Exception {
        // 前端 listFeed: GET /posts?page=1&pageSize=20
        var feed = call("GET", "/posts?page=1&pageSize=20", auth2, null);
        assertThat(feed.path("items").size()).isGreaterThan(0);
        var first = feed.path("items").get(0);
        String postId = first.path("id").asText();
        assertThat(first.has("reactions")).as("列表必须带当前用户回响状态").isTrue();
        assertThat(first.has("commentCount")).isTrue();

        // 前端 loadCommentPreviews: GET /posts/{id}/comments?page=1&pageSize=2
        var preview = call("GET", "/posts/" + postId + "/comments?page=1&pageSize=2", auth2, null);
        assertThat(preview.path("items").isArray()).isTrue();
        assertThat(preview.path("items").size()).isLessThanOrEqualTo(2);
        if (preview.path("items").size() > 0) {
            var comment = preview.path("items").get(0);
            assertThat(comment.has("id")).isTrue();
            assertThat(comment.path("author").has("nickname")).isTrue();
            assertThat(comment.has("content")).isTrue();
            assertThat(comment.has("parentId")).isTrue();
        }
    }

    @Test
    void homeCardLikeTogglesFavoriteThroughReactionApi() throws Exception {
        // 前端 toggleReaction(id,'FAVORITE',active=false) -> POST /posts/1/reactions {"type":"FAVORITE"}
        call("POST", "/posts/1/reactions", auth2, "{\"type\":\"FAVORITE\"}");
        var favorites = call("GET", "/memories/favorites?type=FAVORITE&page=1&pageSize=20", auth2, null);
        assertThat(favorites.path("items").toString()).contains("\"1\"");

        // 前端 toggleReaction(id,'FAVORITE',active=true) -> DELETE /posts/1/reactions?type=FAVORITE
        call("DELETE", "/posts/1/reactions?type=FAVORITE", auth2, null);
        var after = call("GET", "/memories/favorites?type=FAVORITE&page=1&pageSize=20", auth2, null);
        assertThat(after.path("items").toString()).doesNotContain("\"id\":\"1\"");
    }

    @Test
    void commentBodyAndGrayBoxReplyWorkWithParentId() throws Exception {
        // 小光发主留言；小频回复主留言；再点灰框回复（parentId 仍为一级留言 id）

        var created = call("POST", "/posts/1/comments", auth3,
                "{\"content\":\"联调主留言\"}");
        String rootId = created.path("id").asText();

        var reply = call("POST", "/posts/1/comments", auth2,
                "{\"content\":\"联调回复小频\",\"parentId\":" + rootId + "}");
        assertThat(reply.path("parentId").asText()).isEqualTo(rootId);

        var grayReply = call("POST", "/posts/1/comments", auth3,
                "{\"content\":\"联调灰框回复作者\",\"parentId\":" + rootId + "}");
        assertThat(grayReply.path("parentId").asText()).isEqualTo(rootId);

        var list = call("GET", "/posts/1/comments?page=1&pageSize=20", auth2, null);
        assertThat(list.path("items").size()).isGreaterThanOrEqualTo(3);
        assertThat(list.path("items").toString()).contains("联调主留言")
                .contains("联调回复小频").contains("联调灰框回复作者");
    }

    @Test
    void capsuleRequiresBothEventDateAndFutureUnlockAt() throws Exception {
        String future = java.time.LocalDateTime.now().plusDays(3)
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        String eventDay = java.time.LocalDate.now().minusDays(1).toString();
        String missingEventDate = "{\"title\":\"胶囊缺事件日期\",\"content\":\"正文\",\"unlockAt\":\"" + future + "\"}";
        var rejected = http.send(HttpRequest.newBuilder(URI.create(base + "/posts"))
                        .header("Content-Type", "application/json")
                        .header("Authorization", auth2)
                        .POST(HttpRequest.BodyPublishers.ofString(missingEventDate))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(rejected.statusCode()).as(rejected.body()).isEqualTo(400);
        assertThat(rejected.body()).contains("胶囊须填写事件日期和未来开启时间");

        var created = call("POST", "/posts", auth2,
                "{\"title\":\"胶囊完整参数\",\"content\":\"正文\",\"eventDate\":\"" + eventDay
                        + "\",\"unlockAt\":\"" + future + "\"}");
        assertThat(created.path("id").asText()).isNotBlank();
    }
}
