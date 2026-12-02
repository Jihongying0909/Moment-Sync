package com.momentsync.memory;

import static org.assertj.core.api.Assertions.*;

import com.fasterxml.jackson.databind.*;
import com.momentsync.auth.JwtTokenService;
import com.momentsync.media.*;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.context.*;

import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "moment.auth.secret=media-http-integration-test-secret-long-enough",
            "app.capsules.notify-initial-delay-ms=3600000"
        })
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MediaHttpIntegrationTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired NamedParameterJdbcTemplate named;
    @Autowired ImageStorage images;
    @Autowired CapsuleNotifier notifier;
    private final HttpClient http = HttpClient.newHttpClient();
    private static Path directory;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry r) throws Exception {
        directory = Files.createTempDirectory("moment-video-http-");
        r.add("moment.media.directory", () -> directory.toString());
        String url =
                System.getenv()
                        .getOrDefault(
                                "MEMORY_HTTP_TEST_DB_URL",
                                "jdbc:h2:mem:mediahttp;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:")
                && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_memory_http_[a-zA-Z0-9_]+"))
            throw new IllegalArgumentException("只允许独立媒体测试库");
        r.add("spring.datasource.url", () -> url);
        r.add(
                "spring.datasource.username",
                () -> System.getenv().getOrDefault("MEMORY_HTTP_TEST_DB_USER", "sa"));
        r.add("spring.datasource.password", () -> "");
    }

    @BeforeAll
    void schema() throws Exception {
        for (String name : List.of("schema.sql", "seed.sql")) {
            String sql =
                    Files.readString(Path.of("../database", name))
                            .replaceAll("(?is)CREATE DATABASE.*?;", "")
                            .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) db.execute(statement);
        }
    }

    @AfterAll
    void clean() throws Exception {
        try (var files = Files.walk(directory)) {
            for (Path p : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
        }
    }

    URI uri(String path) {
        return URI.create("http://127.0.0.1:" + port + path);
    }

    String local(String url) {
        return url.substring(url.indexOf("/api/"));
    }

    HttpResponse<byte[]> send(HttpRequest request) throws Exception {
        return http.send(request, HttpResponse.BodyHandlers.ofByteArray());
    }

    HttpResponse<byte[]> upload(byte[] bytes, String filename, String type) throws Exception {
        String boundary = "momentIntegrationBoundary";
        byte[] before =
                ("--"
                                + boundary
                                + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
                                + filename
                                + "\"\r\nContent-Type: "
                                + type
                                + "\r\n\r\n")
                        .getBytes(StandardCharsets.UTF_8);
        byte[] after = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
        return send(
                HttpRequest.newBuilder(uri("/api/files/videos"))
                        .header("Authorization", "Bearer " + tokens.issue(2))
                        .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                        .POST(
                                HttpRequest.BodyPublishers.concat(
                                        HttpRequest.BodyPublishers.ofByteArray(before),
                                        HttpRequest.BodyPublishers.ofByteArray(bytes),
                                        HttpRequest.BodyPublishers.ofByteArray(after)))
                        .build());
    }

    @Test
    void servesPlayableMp4RangesAndRevokesExpiredAndOfflineReferences() throws Exception {
        byte[] video = Files.readAllBytes(Path.of("src/test/resources/one-frame.mp4"));
        var uploaded = upload(video, "sample.mp4", "video/mp4");
        assertThat(uploaded.statusCode()).isEqualTo(200);
        String preview = json.readTree(uploaded.body()).path("data").path("url").asText();
        var request =
                Map.of(
                        "title",
                        "视频回忆",
                        "content",
                        "真实 HTTP 测试",
                        "visibility",
                        "PRIVATE",
                        "media",
                        List.of(Map.of("type", "VIDEO", "url", preview, "sortOrder", 0)));
        var created =
                send(
                        HttpRequest.newBuilder(uri("/api/posts"))
                                .header("Authorization", "Bearer " + tokens.issue(2))
                                .header("Content-Type", "application/json")
                                .POST(
                                        HttpRequest.BodyPublishers.ofByteArray(
                                                json.writeValueAsBytes(request)))
                                .build());
        assertThat(created.statusCode()).isEqualTo(200);
        JsonNode post = json.readTree(created.body()).path("data");
        String url = post.path("media").get(0).path("url").asText();
        long id = Long.parseLong(post.path("id").asText());
        var partial =
                send(
                        HttpRequest.newBuilder(uri(local(url)))
                                .header("Range", "bytes=0-31")
                                .GET()
                                .build());
        assertThat(partial.statusCode()).isEqualTo(206);
        assertThat(partial.body()).isEqualTo(Arrays.copyOf(video, 32));
        assertThat(partial.headers().firstValue("Content-Range"))
                .contains("bytes 0-31/" + video.length);
        assertThat(partial.headers().firstValue("Cache-Control")).contains("private, no-store");
        assertThat(
                        send(HttpRequest.newBuilder(uri(local(url)))
                                        .header("Range", "bytes=999999-1000000")
                                        .GET()
                                        .build())
                                .statusCode())
                .isEqualTo(416);
        assertThat(
                        send(HttpRequest.newBuilder(uri(URI.create(url).getPath())).GET().build())
                                .statusCode())
                .isEqualTo(404);
        String source =
                db.queryForObject(
                        "SELECT media_url FROM post_media WHERE post_id=?", String.class, id);
        var oldSigner =
                new MediaAssets(
                        named,
                        images,
                        Clock.offset(Clock.system(MemoryClock.ZONE), Duration.ofHours(-2)),
                        "http://localhost:8080",
                        "media-http-integration-test-secret-long-enough",
                        600);
        String expired = oldSigner.readUrl(source, 2, "P", id);
        assertThat(send(HttpRequest.newBuilder(uri(local(expired))).GET().build()).statusCode())
                .isEqualTo(404);
        db.update("UPDATE post SET status='OFFLINE' WHERE id=?", id);
        assertThat(send(HttpRequest.newBuilder(uri(local(url))).GET().build()).statusCode())
                .isEqualTo(404);
    }

    @Test
    void concurrentSchedulersDeliverOneNotification() throws Exception {
        db.update(
                "INSERT INTO post(user_id,title,content,unlock_at) VALUES(2,'并发胶囊','正文','2020-01-01"
                        + " 00:00:00')");
        long id = db.queryForObject("SELECT MAX(id) FROM post", Long.class);
        var workers = java.util.concurrent.Executors.newFixedThreadPool(2);
        var gate = new java.util.concurrent.CountDownLatch(1);
        try {
            var first =
                    workers.submit(() -> {
                        gate.await();
                        notifier.notifyDue();
                        return true;
                    });
            var second =
                    workers.submit(() -> {
                        gate.await();
                        notifier.notifyDue();
                        return true;
                    });
            gate.countDown();
            first.get(15, java.util.concurrent.TimeUnit.SECONDS);
            second.get(15, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(
                            db.queryForObject(
                                    "SELECT COUNT(*) FROM notification WHERE target_id=? AND"
                                            + " type='CAPSULE_UNLOCKED'",
                                    Long.class,
                                    id))
                    .isEqualTo(1);
        } finally {
            workers.shutdownNow();
        }
    }

    @Test
    void failedNotificationRollsBackMarkerAndCanRetry() throws Exception {
        db.update(
                "INSERT INTO post(user_id,title,content,unlock_at) VALUES(2,'重试胶囊','正文','2019-01-01"
                    + " 00:00:00')");
        long id = db.queryForObject("SELECT MAX(id) FROM post", Long.class);
        boolean mysql;
        try (var connection = db.getDataSource().getConnection()) {
            mysql = connection.getMetaData().getDatabaseProductName().equals("MySQL");
        }
        db.execute(
                "ALTER TABLE notification ADD CONSTRAINT capsule_delivery_fail"
                    + " CHECK(type<>'CAPSULE_UNLOCKED')");
        try {
            assertThatThrownBy(() -> notifier.notifyDue())
                    .isInstanceOf(org.springframework.dao.DataAccessException.class);
            assertThat(
                            db.queryForObject(
                                    "SELECT COUNT(*) FROM capsule_notification WHERE post_id=?",
                                    Long.class,
                                    id))
                    .isZero();
        } finally {
            db.execute(
                    "ALTER TABLE notification DROP "
                            + (mysql ? "CHECK " : "CONSTRAINT ")
                            + "capsule_delivery_fail");
        }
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
    void rejectsFakeWrongTypeAndOversizedVideo() throws Exception {
        assertThat(
                        upload(
                                        "not an mp4".getBytes(StandardCharsets.UTF_8),
                                        "fake.mp4",
                                        "video/mp4")
                                .statusCode())
                .isEqualTo(400);
        byte[] video = Files.readAllBytes(Path.of("src/test/resources/one-frame.mp4"));
        assertThat(upload(video, "fake.jpg", "image/jpeg").statusCode()).isEqualTo(400);
        assertThat(upload(new byte[50 * 1024 * 1024 + 1], "large.mp4", "video/mp4").statusCode())
                .isEqualTo(413);
    }
}
