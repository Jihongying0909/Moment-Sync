package com.momentsync.agent;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.InetSocketAddress;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:week3ai;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "moment.auth.secret=test-only-fixed-secret-for-week3-ai", "LLM_API_KEY=test-key",
        "LLM_MODEL=test-model"
})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class Week3AiIntegrationTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static HttpServer model;
    private static volatile String reply;

    @Autowired MockMvc mvc;
    @Autowired JwtTokenService tokens;
    @Autowired JdbcTemplate jdbc;

    @DynamicPropertySource
    static void modelEndpoint(DynamicPropertyRegistry registry) throws Exception {
        model = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        model.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                exchange.getRequestBody().readAllBytes();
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
    void initialize() throws Exception {
        for (String file : new String[]{"schema.sql", "seed.sql"}) {
            String sql = Files.readString(Path.of("../database", file))
                    .replaceAll("(?is)CREATE DATABASE.*?;", "")
                    .replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) {
                if (!statement.isBlank()) jdbc.execute(statement);
            }
        }
    }

    @AfterAll
    static void stopModel() {
        if (model != null) model.stop(0);
    }

    @Test
    void seasonRecommendAcceptsModelIdsAndFallsBackToLocalSpots() throws Exception {
        reply = "{\"spotIds\":[\"3\",\"4\"],\"reply\":\"杜鹃山和汇星楼适合十二月拍摄。\"}";
        mvc.perform(post("/api/agent/scenery/season-recommend")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"campus\":\"YUEHAI\",\"month\":12}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.spots.length()").value(2))
                .andExpect(jsonPath("$.data.spots[0].id").value("3"))
                .andExpect(jsonPath("$.data.spots[0].campus").value("YUEHAI"))
                .andExpect(jsonPath("$.data.spotIds[0]").value("3"));

        reply = "{\"spotIds\":[\"9999\"],\"reply\":\"不存在点位\"}";
        mvc.perform(post("/api/agent/scenery/season-recommend")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"campus\":\"YUEHAI\",\"month\":12}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.spots.length()").value(3));

        reply = "不是 JSON";
        mvc.perform(post("/api/agent/scenery/season-recommend")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"campus\":\"YUEHAI\",\"month\":12}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.spots.length()").value(3));
    }

    @Test
    void blessingPadsLocalQuotesAndFallsBackWhenTheModelFails() throws Exception {
        reply = "{\"suggestions\":[\"第一句\",\"第二句\"]}";
        mvc.perform(post("/api/agent/scenery/blessing")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"spotId\":\"3\",\"draftText\":\"今天拍了红杉\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.suggestions.length()").value(3));

        reply = "{\"suggestions\":[\"第一句\",\"第二句\",\"第三句\"]}";
        mvc.perform(post("/api/agent/scenery/blessing")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"spotId\":\"3\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.suggestions.length()").value(3));

        reply = "不是 JSON";
        mvc.perform(post("/api/agent/scenery/blessing")
                        .header("Authorization", bearer(tokens.issue(2)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"spotId\":\"3\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.suggestions.length()").value(3));
    }

    @Test
    void dailyBriefStillReturnsStatsWhenTheModelFails() throws Exception {
        reply = "不是 JSON";
        mvc.perform(get("/api/admin/agent/daily-brief")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.summary").isNotEmpty())
                .andExpect(jsonPath("$.data.stats.pendingReports").value(1));
    }

    @Test
    void adminQueryFallsBackToRulesWhenTheModelFails() throws Exception {
        reply = "不是 JSON";
        mvc.perform(post("/api/admin/agent/query")
                        .header("Authorization", bearer(tokens.issue(1)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"今天举报最多的是哪类内容？\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.summary").isNotEmpty());
    }

    @Test
    void reportSuggestionUsesRuleBasedRiskWhenTheModelFails() throws Exception {
        reply = "不是 JSON";
        mvc.perform(post("/api/admin/reports/1/ai-suggest")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.riskLevel").value("MEDIUM"))
                .andExpect(jsonPath("$.data.recommendedAction").value("OFFLINE"))
                .andExpect(jsonPath("$.data.suggestion").isNotEmpty());
    }

    @Test
    void regularUserCannotUseAdminAi() throws Exception {
        mvc.perform(get("/api/admin/agent/daily-brief")
                        .header("Authorization", bearer(tokens.issue(2))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(40301));
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }
}
