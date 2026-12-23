package com.momentsync.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import javax.imageio.ImageIO;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "moment.auth.secret=test-only-admin-comment-images-secret",
        "moment.media.public-base-url=https://images.example.test"
})
@AutoConfigureMockMvc
class AdminCommentImagesIntegrationTest {
    static final Path UPLOADS;
    static {
        try { UPLOADS = Files.createTempDirectory("moment-admin-comment-images-"); }
        catch (Exception e) { throw new ExceptionInInitializerError(e); }
    }

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) {
        registry.add("moment.media.directory", UPLOADS::toString);
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:admincommentimages;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        registry.add("spring.datasource.username", () -> "sa");
        registry.add("spring.datasource.password", () -> "");
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;

    @BeforeEach
    void initialize() throws Exception {
        String schema = Files.readString(Path.of("../database/schema.sql"))
                .replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
        for (String statement : schema.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        for (String table : new String[]{"content_report", "media_asset", "admin_audit_log", "comment", "post_tag",
                "post_media", "post", "tag", "`user`"}) {
            jdbc.update("DELETE FROM " + table);
        }
        String seed = Files.readString(Path.of("src/test/resources/week1-seed.sql")).replaceAll("(?im)^USE .*?;", "");
        for (String statement : seed.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
    }

    @AfterAll
    static void cleanup() throws Exception {
        try (var files = Files.list(UPLOADS)) {
            for (Path file : files.toList()) Files.delete(file);
        }
        Files.deleteIfExists(UPLOADS);
    }

    @Test
    void adminReviewListsPreviewImageOnlyCommentsAfterThePostGoesOffline() throws Exception {
        String author = "Bearer " + tokens.issue(2);
        String admin = "Bearer " + tokens.issue(1);

        byte[] png = png();
        String uploaded = json.readTree(mvc.perform(multipart("/api/files/images")
                        .file(new MockMultipartFile("file", "comment.png", "image/png", png))
                        .header("Authorization", author))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data").path("imageUrl").asText();

        String commentId = json.readTree(mvc.perform(post("/api/posts/1/comments")
                        .header("Authorization", author).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("content", "", "imageUrls", List.of(uploaded)))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data").path("id").asText();

        mvc.perform(get(java.net.URI.create(uploaded).getPath())).andExpect(status().isNotFound());

        JsonNode listed = commentItem(admin, commentId);
        assertThat(listed.path("content").asText()).isEmpty();
        assertReadablePreview(listed.path("imageUrls"));

        jdbc.update("""
                INSERT INTO content_report (reporter_id,target_type,target_id,reason_category,reason_detail)
                VALUES (3,'COMMENT',?,'OTHER','图片待审')
                """, Long.parseLong(commentId));

        JsonNode report = reportItem(admin, commentId);
        assertThat(report.path("targetContent").asText()).isEmpty();
        assertReadablePreview(report.path("imageUrls"));

        mvc.perform(patch("/api/admin/posts/1/status").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"OFFLINE\"}"))
                .andExpect(status().isOk());

        assertReadablePreview(commentItem(admin, commentId).path("imageUrls"));
        assertReadablePreview(reportItem(admin, commentId).path("imageUrls"));

        JsonNode textComment = commentItem(admin, "1");
        assertThat(textComment.path("content").asText()).isEqualTo("一起加油，期待看到最终成果！");
        assertThat(textComment.path("imageUrls")).isEmpty();
    }

    private void assertReadablePreview(JsonNode imageUrls) throws Exception {
        assertThat(imageUrls).hasSize(1);
        String image = imageUrls.get(0).asText();
        assertThat(image).contains("/api/files/assets/").contains("ticket=");
        var uri = java.net.URI.create(image);
        mvc.perform(get(uri.getPath() + "?" + uri.getQuery()))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .contentType(MediaType.IMAGE_PNG));
    }

    private JsonNode commentItem(String admin, String commentId) throws Exception {
        JsonNode items = json.readTree(mvc.perform(get("/api/admin/comments").param("postId", "1")
                        .header("Authorization", admin))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data").path("items");
        for (JsonNode item : items) if (commentId.equals(item.path("id").asText())) return item;
        throw new AssertionError("后台评论列表没有评论 " + commentId);
    }

    private JsonNode reportItem(String admin, String commentId) throws Exception {
        JsonNode items = json.readTree(mvc.perform(get("/api/admin/reports").param("status", "PENDING")
                        .param("targetType", "COMMENT").header("Authorization", admin))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data").path("items");
        for (JsonNode item : items) if (commentId.equals(item.path("targetId").asText())) return item;
        throw new AssertionError("后台举报列表没有评论 " + commentId);
    }

    private static byte[] png() throws Exception {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4, 3, BufferedImage.TYPE_INT_RGB), "png", output);
        return output.toByteArray();
    }
}
