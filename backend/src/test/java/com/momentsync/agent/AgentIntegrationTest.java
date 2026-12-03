package com.momentsync.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

// This suite substitutes search and deliberately tests a missing recommendation provider.
@SpringBootTest(properties = {
        "moment.agent.discovery-enabled=false",
        "spring.datasource.url=jdbc:h2:mem:agent;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "moment.auth.secret=test-only-fixed-secret-for-agent-integration", "LLM_API_KEY=local-test-key", "LLM_MODEL=test-model"
})
@AutoConfigureMockMvc
@Import(AgentIntegrationTest.SearchFixture.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AgentIntegrationTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static HttpServer model;
    private static volatile String reply;
    private static volatile String modelRequest;
    @Autowired private MockMvc mvc;
    @Autowired private JwtTokenService tokens;
    @Autowired private JdbcTemplate jdbc;

    @DynamicPropertySource
    static void modelEndpoint(DynamicPropertyRegistry registry) throws Exception {
        model = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        model.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                modelRequest = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                byte[] bytes = JSON.writeValueAsBytes(Map.of("choices",
                        List.of(Map.of("message", Map.of("content", reply)))));
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
        model.start();
        registry.add("LLM_BASE_URL", () -> "http://127.0.0.1:" + model.getAddress().getPort() + "/v1");
    }

    @BeforeAll
    void fixtures() throws Exception {
        for (Path path : List.of(Path.of("../database/schema.sql"), Path.of("src/test/resources/week1-seed.sql"))) {
            String script = Files.readString(path).replaceAll("(?is)CREATE DATABASE.*?;", "")
                    .replaceAll("(?im)^USE .*?;", "");
            for (String statement : script.split(";")) {
                if (!statement.isBlank()) jdbc.execute(statement);
            }
        }
        jdbc.update("UPDATE post SET visibility='PRIVATE' WHERE id=2");
        jdbc.update("UPDATE post SET unlock_at='2099-01-01 00:00:00' WHERE id=3");
        jdbc.update("INSERT INTO post(id,user_id,title,content) VALUES (9,3,'他人公开印记','校运会')");
    }

    @AfterAll
    static void closeModel() {
        if (model != null) model.stop(0);
    }

    @Test
    void chatRejectsInvalidModelOutputAndUnavailableBusinessQueries() throws Exception {
        reply = "不是 JSON";
        mvc.perform(chat()).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("拾光助手暂不可用"));
        reply = "{\"intent\":\"SIMILAR_USERS\"}";
        mvc.perform(chat()).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value(50301))
                .andExpect(jsonPath("$.message").value("同频推荐暂不可用"));
    }

    @Test
    void chatOnlyReturnsReadablePostsAndUsesOwnPostsToPreviewAStory() throws Exception {
        reply = "{\"intent\":\"SEARCH\"}";
        mvc.perform(chat()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.posts.length()").value(2))
                .andExpect(jsonPath("$.data.posts[0].id").value("9"))
                .andExpect(jsonPath("$.data.posts[1].id").value("1"));
        reply = "{\"intent\":\"STORY_DRAFT\",\"storyTitle\":\"校园故事\"}";
        mvc.perform(chat()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.storyDraft.postIds.length()").value(1))
                .andExpect(jsonPath("$.data.storyDraft.postIds[0]").value("1"))
                .andExpect(jsonPath("$.data.storyDraft.posts[0].id").value("1"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM story_collection", Long.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM user_follow", Long.class)).isZero();
    }

    @Test
    void polishUsesDraftAndDiscardsUnavailableSuggestions() throws Exception {
        reply = """
                {"polishedTitle":"图书馆的晚霞","polishedContent":"去图书馆看晚霞",
                 "recommendedTagIds":["9999","2"],"recommendedMood":"不存在的心情","recommendedCircleId":"9999"}
                """;
        mvc.perform(post("/api/agent/polish").header("Authorization", "Bearer " + tokens.issue(2))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"测试草稿原文\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.polishedTitle").value("图书馆的晚霞"))
                .andExpect(jsonPath("$.data.recommendedTags.length()").value(1))
                .andExpect(jsonPath("$.data.recommendedTags[0].id").value("2"))
                .andExpect(jsonPath("$.data.recommendedMood").isEmpty())
                .andExpect(jsonPath("$.data.recommendedCircle").isEmpty());
        assertThat(modelRequest).contains("测试草稿原文");
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder chat() {
        return post("/api/agent/chat").header("Authorization", "Bearer " + tokens.issue(2))
                .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"帮我看看校园印记\"}");
    }

    @TestConfiguration
    static class SearchFixture {
        @Bean
        AgentSearch searchFixture() {
            return (viewer, criteria, limit) -> List.of(2L, 9L, 3L, 1L);
        }
    }
}
