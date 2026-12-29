package com.momentsync.scenery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "moment.auth.secret=test-only-scenery-assets-secret-at-least-32-bytes",
        "spring.datasource.url=jdbc:h2:mem:sceneryfoundation;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SceneryFoundationIntegrationTest {
    private static Path uploads;

    @DynamicPropertySource
    static void mediaDirectory(DynamicPropertyRegistry registry) throws IOException {
        uploads = Files.createTempDirectory("moment-scenery-assets-");
        registry.add("moment.media.directory", () -> uploads.toString());
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @BeforeAll
    void initialize() throws Exception {
        for (String file : new String[]{"schema.sql", "seed.sql"}) {
            String sql = Files.readString(Path.of("../database", file))
                    .replaceAll("(?is)CREATE DATABASE.*?;", "")
                    .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
        }
        Path scenery = Files.createDirectories(uploads.resolve("scenery"));
        Files.write(scenery.resolve("map-yuehai.jpg"), new byte[]{1});
        Files.writeString(scenery.resolve("notes.txt"), "not an image");
    }

    @AfterAll
    void clean() throws Exception {
        try (var files = Files.walk(uploads)) {
            for (Path path : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
        }
    }

    @Test
    void seedsThirtyTwoSpotsAndParsesTheirJson() {
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM scenery_spot", Integer.class)).isEqualTo(32);

        String months = jdbc.queryForObject("SELECT bloom_months_json FROM scenery_spot WHERE id=3", String.class);
        assertThat(SceneryJson.months(months)).containsExactly(12, 1, 2);

        String quotes = jdbc.queryForObject("SELECT fallback_quotes_json FROM scenery_spot WHERE id=3", String.class);
        assertThat(SceneryJson.quotes(quotes)).hasSize(3);
    }

    @Test
    void servesSceneryAssetsWithoutAuthentication() throws Exception {
        mvc.perform(get("/uploads/scenery/map-yuehai.jpg"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/jpeg"))
                .andExpect(header().string("Cache-Control", "public, max-age=604800"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void rejectsUnknownFileTypesAndMissingFiles() throws Exception {
        mvc.perform(get("/uploads/scenery/notes.txt")).andExpect(status().isNotFound());
        mvc.perform(get("/uploads/scenery/missing.jpg")).andExpect(status().isNotFound());
    }
}
