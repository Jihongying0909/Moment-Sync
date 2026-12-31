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
    private static final Queue<Map<String, Object>> SCRIPTED_MESSAGES = new ConcurrentLinkedQueue<>();
    private static final Queue<String> MODEL_REQUESTS = new ConcurrentLinkedQueue<>();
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
                MODEL_REQUESTS.add(modelRequest);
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
        MODEL_REQUESTS.clear();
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
        jdbc.update("""
                INSERT INTO scenery_spot(id,code,name,campus,location_hint,category,bloom_months_json,stamp_label,
                    map_x,map_y,cover_url,description,photo_tip,fallback_quotes_json,sort_order)
                VALUES (1,'TST-YH-01','杜鹃山落羽杉','YUEHAI','杜鹃山坡','FLORA','[12,1,2]','杉红',
                    55.0,64.0,'/uploads/scenery/szu-yh-03.webp','十二月焦糖红杉','傍晚拍摄','["落羽杉真美"]',1)
                """);
    }

    @AfterAll
    static void closeModel() {
        if (model != null) model.stop(0);
    }

    @Test
    void chatRejectsInvalidIntentAndUnavailableBusinessQueries() throws Exception {
        reply = "{\"intent\":\"NOPE\"}";
        mvc.perform(chat()).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("拾光助手暂不可用"));
        reply = "{\"intent\":\"SIMILAR_USERS\"}";
        mvc.perform(chat()).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value(50301))
                .andExpect(jsonPath("$.message").value("同频推荐暂不可用"));
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "tc_sim", "type", "function",
                        "function", Map.of("name", "find_similar_users", "arguments", "{}")))));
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
    void chatRunsMultiRoundToolCallingForStoryDraftAndScenery() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "call_1", "type", "function",
                        "function", Map.of("name", "search_posts", "arguments", "{\"mineOnly\":true}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "call_2", "type", "function",
                        "function", Map.of("name", "build_story_draft",
                                "arguments", "{\"title\":\"我的校园光影\",\"description\":\"来自真实印记\",\"postIds\":[\"1\",\"9\",\"2\"]}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "已根据你的真实印记整理好《我的校园光影》草稿。"));

        mvc.perform(chat()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intent").value("STORY_DRAFT"))
                .andExpect(jsonPath("$.data.reply").value("已根据你的真实印记整理好《我的校园光影》草稿。"))
                .andExpect(jsonPath("$.data.storyDraft.title").value("我的校园光影"))
                .andExpect(jsonPath("$.data.storyDraft.postIds.length()").value(1))
                .andExpect(jsonPath("$.data.storyDraft.postIds[0]").value("1"));
        assertThat(modelRequest).contains("我的校园光影");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM story_collection", Long.class)).isZero();

        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "call_sc", "type", "function",
                        "function", Map.of("name", "recommend_scenery", "arguments", "{\"campus\":\"YUEHAI\",\"month\":12}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "十二月可以去看看当季风物～"));

        mvc.perform(chat()).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intent").value("SCENERY"))
                .andExpect(jsonPath("$.data.reply").value("十二月可以去看看当季风物～"))
                .andExpect(jsonPath("$.data.scenerySpots.length()").value(1))
                .andExpect(jsonPath("$.data.scenerySpots[0].name").value("杜鹃山落羽杉"));
    }

    @Test
    void polishUsesDraftStripsMarkdownFenceAndDiscardsUnavailableSuggestions() throws Exception {
        reply = """
                ```json
                {"polishedTitle":"图书馆的晚霞","polishedContent":"去图书馆看晚霞",
                 "recommendedTagIds":["9999","2"],"recommendedMood":"不存在的心情","recommendedCircleId":"9999"}
                ```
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

    @Test
    void readableCommonPointsFormatsInteractionIds() {
        List<String> points = Week2DiscoveryAdapters.readableCommonPoints(Map.of(
                "TAG", List.of("摄影", "学习"),
                "INTERACTION", List.of("6", "9"),
                "LOCATION", List.of("图书馆")));
        assertThat(points).containsExactlyInAnyOrder("摄影", "学习", "图书馆", "共同互动过 2 篇印记");
        assertThat(points).doesNotContain("6", "9");
    }

    @Test
    void sanitizePlainReplyStripsMarkdownAndSourceTags() {
        String raw = """
                ### 本周推荐
                **杜鹃山落羽杉** 很出片，参考 `szu-yh-03` [来源：find_similar_users]

                | 词条 | 类别 |
                |---|---|
                | 代课代考 | AD_CHEAT |


                欢迎去看看【来源：search_posts】
                """;
        String cleaned = ModelClient.sanitizePlainReply(raw);
        assertThat(cleaned)
                .doesNotContain("**", "###", "`", "|---|", "find_similar_users", "search_posts", "来源：")
                .contains("本周推荐")
                .contains("杜鹃山落羽杉")
                .contains("· 词条 · 类别")
                .contains("· 代课代考 · AD_CHEAT")
                .contains("欢迎去看看");
    }

    @Test
    void chatForcesToolCallOnLookupWithHistoryAndKeepsAutoOnTitleRewrite() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", "", "tool_calls", List.of(
                Map.of("id", "tc_lookup", "type", "function",
                        "function", Map.of("name", "search_posts", "arguments", "{\"keyword\":\"图书馆\"}")))));
        SCRIPTED_MESSAGES.add(Map.of("content", "**图书馆** 有 1 条印记 [来源：search_posts]"));

        mvc.perform(post("/api/agent/chat").header("Authorization", "Bearer " + tokens.issue(2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"最近大家在图书馆或者看日落的印记有哪些？\",\"history\":[{\"role\":\"user\",\"content\":\"你好\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reply").value("图书馆 有 1 条印记"))
                .andExpect(jsonPath("$.data.posts.length()").value(2));
        String lookupFirstReq = MODEL_REQUESTS.poll();
        String lookupSecondReq = MODEL_REQUESTS.poll();
        assertThat(lookupFirstReq).contains("\"tool_choice\":\"required\"");
        assertThat(lookupSecondReq).contains("\"tool_choice\":\"auto\"");

        MODEL_REQUESTS.clear();
        SCRIPTED_MESSAGES.add(Map.of("content", "可以叫《露珠与红杉》。"));
        mvc.perform(post("/api/agent/chat").header("Authorization", "Bearer " + tokens.issue(2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"帮我换一个更文艺一点的标题\",\"history\":[{\"role\":\"assistant\",\"content\":\"《旧标题》\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reply").value("可以叫《露珠与红杉》。"));
        assertThat(MODEL_REQUESTS.poll()).contains("\"tool_choice\":\"auto\"");
    }

    @Test
    void chatPrefetchesSingleIntentSceneryInOneModelRound() throws Exception {
        SCRIPTED_MESSAGES.add(Map.of("content", "**杜鹃山落羽杉**十二月最出片！"));
        mvc.perform(post("/api/agent/chat").header("Authorization", "Bearer " + tokens.issue(2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"最近校园里有哪些当季风物？\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intent").value("SCENERY"))
                .andExpect(jsonPath("$.data.scenerySpots.length()").value(1))
                .andExpect(jsonPath("$.data.scenerySpots[0].name").value("杜鹃山落羽杉"))
                .andExpect(jsonPath("$.data.reply").value("杜鹃山落羽杉十二月最出片！"));
        assertThat(MODEL_REQUESTS).hasSize(1);
        assertThat(MODEL_REQUESTS.poll()).contains("杜鹃山落羽杉");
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
