package com.momentsync.agent;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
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
    private static final Queue<Map<String, Object>> SCRIPTED_MESSAGES = new ConcurrentLinkedQueue<>();
    private static final Queue<String> REQUESTS = new ConcurrentLinkedQueue<>();
    private static HttpServer model;
    private static volatile String reply;
    private static volatile String lastRequest;

    @Autowired MockMvc mvc;
    @Autowired JwtTokenService tokens;
    @Autowired JdbcTemplate jdbc;

    @DynamicPropertySource
    static void modelEndpoint(DynamicPropertyRegistry registry) throws Exception {
        model = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        model.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                lastRequest = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                REQUESTS.add(lastRequest);
                Map<String, Object> next = SCRIPTED_MESSAGES.poll();
                Map<String, Object> msg = next != null ? next : Map.of("content", reply);
                byte[] bytes = JSON.writeValueAsBytes(Map.of("choices",
                        List.of(Map.of("message", msg))));
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
        model.start();
        registry.add("LLM_BASE_URL", () -> "http://127.0.0.1:" + model.getAddress().getPort() + "/v1");
    }

    @BeforeEach
    void clearQueue() {
        SCRIPTED_MESSAGES.clear();
        REQUESTS.clear();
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
        mvc.perform(get("/api/admin/agent/daily-brief?refresh=true")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.summary").isNotEmpty())
                .andExpect(jsonPath("$.data.stats.pendingReports").value(1));
    }

    @Test
    void adminQueryFallsBackToRulesWhenTheModelFails() throws Exception {
        reply = "";
        mvc.perform(post("/api/admin/agent/query")
                        .header("Authorization", bearer(tokens.issue(1)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"今天举报最多的是哪类内容？\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("FALLBACK"))
                .andExpect(jsonPath("$.data.summary").isNotEmpty())
                .andExpect(jsonPath("$.data.links[0].path").value("/reports"));
    }

    @Test
    void adminQueryRunsMultiToolCallingAndReturnsActionLinks() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "tc_1", "type", "function",
                        "function", Map.of("name", "get_dashboard_overview", "arguments", "{}")),
                Map.of("id", "tc_2", "type", "function",
                        "function", Map.of("name", "list_reports", "arguments", "{\"status\":\"PENDING\"}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "目前有 1 条待处理印记举报，建议前往举报审核工作台处理。"));

        mvc.perform(post("/api/admin/agent/query")
                        .header("Authorization", bearer(tokens.issue(1)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"对比一下大屏趋势和待处理举报\",\"history\":[{\"role\":\"user\",\"content\":\"先看看大屏\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.summary").value("目前有 1 条待处理印记举报，建议前往举报审核工作台处理。"))
                .andExpect(jsonPath("$.data.toolsUsed[0]").value("get_dashboard_overview"))
                .andExpect(jsonPath("$.data.toolsUsed[1]").value("list_reports"))
                .andExpect(jsonPath("$.data.links[0].path").value("/"))
                .andExpect(jsonPath("$.data.links[1].path").value("/reports"));
        org.assertj.core.api.Assertions.assertThat(lastRequest).contains("先看看大屏");
    }

    @Test
    void adminQueryPrefetchesSingleIntentAndSanitizesMarkdown() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", """
                **当前敏感词** [来源：list_sensitive_words]
                | 词条 | 类别 |
                |---|---|
                | 代课代考 | AD_CHEAT |
                """));

        mvc.perform(post("/api/admin/agent/query")
                        .header("Authorization", bearer(tokens.issue(1)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"当前启用的敏感词有哪些？\",\"history\":[{\"role\":\"assistant\",\"content\":\"上一轮审计日志提到敏感词 ID 3\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.toolsUsed[0]").value("list_sensitive_words"))
                .andExpect(jsonPath("$.data.links[0].path").value("/security"))
                .andExpect(jsonPath("$.data.summary").value("当前敏感词\n· 词条 · 类别\n· 代课代考 · AD_CHEAT"));
        org.assertj.core.api.Assertions.assertThat(REQUESTS).hasSize(1);
        org.assertj.core.api.Assertions.assertThat(REQUESTS.poll()).contains("代课代考");
    }

    @Test
    void adminQueryForcesToolChoiceForCompoundQuestionWithHistory() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "tc_cmp", "type", "function",
                        "function", Map.of("name", "list_reports", "arguments", "{\"status\":\"PENDING\"}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "已核对举报与敏感词状态。"));

        mvc.perform(post("/api/admin/agent/query")
                        .header("Authorization", bearer(tokens.issue(1)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"待处理举报和敏感词有什么关联？\",\"history\":[{\"role\":\"user\",\"content\":\"你好\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.summary").value("已核对举报与敏感词状态。"));
        String firstReq = REQUESTS.poll();
        String secondReq = REQUESTS.poll();
        org.assertj.core.api.Assertions.assertThat(firstReq).contains("\"tool_choice\":\"required\"");
        org.assertj.core.api.Assertions.assertThat(secondReq).contains("\"tool_choice\":\"auto\"");
    }

    @Test
    void dailyBriefCachesSuccessfulLlmResponseUntilForcedRefresh() throws Exception {
        reply = "{\"summary\":\"第一份简报\"}";
        mvc.perform(get("/api/admin/agent/daily-brief?refresh=true")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.summary").value("第一份简报"));
        org.assertj.core.api.Assertions.assertThat(REQUESTS).hasSize(1);

        reply = "{\"summary\":\"第二份简报\"}";
        mvc.perform(get("/api/admin/agent/daily-brief")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.summary").value("第一份简报"));
        org.assertj.core.api.Assertions.assertThat(REQUESTS).hasSize(1);

        mvc.perform(get("/api/admin/agent/daily-brief?refresh=true")
                        .header("Authorization", bearer(tokens.issue(1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.source").value("LLM"))
                .andExpect(jsonPath("$.data.summary").value("第二份简报"));
        org.assertj.core.api.Assertions.assertThat(REQUESTS).hasSize(2);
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
