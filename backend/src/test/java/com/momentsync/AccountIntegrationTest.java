package com.momentsync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

@SpringBootTest(properties = {
        "moment.auth.secret=test-only-fixed-secret-for-account-integration",
        "moment.auth.issuer=moment-sync-account-test"
})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@Transactional
class AccountIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired JwtEncoder encoder;
    @Autowired BCryptPasswordEncoder passwords;
    @Autowired ObjectMapper json;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("WEEK2_TEST_DB_URL",
                "jdbc:h2:mem:account;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week2_test_* database for account integration tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("WEEK2_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("WEEK2_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void initialize() throws Exception {
        for (Path file : new Path[]{Path.of("../database/schema.sql"), Path.of("src/test/resources/week1-seed.sql")}) {
            String sql = Files.readString(file).replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
            for (String statement : sql.split(";")) {
                if (!statement.isBlank()) jdbc.execute(statement);
            }
        }
    }

    @Test
    void registersUserWithBcryptAndDatabaseEnforcedUniqueUsername() throws Exception {
        JsonNode data = data(register(" new_student ", "password-123", " 新同学 ").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role").value("USER"))
                .andExpect(jsonPath("$.data.user.nickname").value("新同学")));
        String hash = jdbc.queryForObject("SELECT password_hash FROM `user` WHERE username='new_student'", String.class);
        assertThat(passwords.matches("password-123", hash)).isTrue();
        String token = data.path("token").asText();
        me(token).andExpect(status().isOk()).andExpect(jsonPath("$.data.username").value("new_student"));
        register("new_student", "password-456", "另一同学").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(40901));
    }

    @Test
    void rejectsNonStringInputsAndPasswordCharacterAndByteLimits() throws Exception {
        for (String body : new String[]{"[]", "{}", "{\"username\":7,\"password\":\"password-123\",\"nickname\":\"name\"}",
                "{\"username\":\"x\",\"password\":12345678,\"nickname\":\"name\"}",
                "{\"username\":\"x\",\"password\":\"password-123\",\"nickname\":true}"}) {
            mvc.perform(post("/api/auth/register").contentType("application/json").content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        for (String password : new String[]{"1234567", "中".repeat(25), " ".repeat(8)}) {
            register("new", password, "name").andExpect(status().isBadRequest());
        }
        register("boundary", "中".repeat(24), "name").andExpect(status().isOk());
        mvc.perform(put("/api/users/me/password").header("Authorization", bearer(tokens.issue(2)))
                .contentType("application/json").content("{\"oldPassword\":true,\"newPassword\":\"password-123\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void passwordsRequireValidUtf8AtEveryEntryPoint() throws Exception {
        for (String escape : new String[]{"\\uD800", "\\uDC00"}) {
            String body = "{\"username\":\"unicode-review\",\"nickname\":\"同学\",\"password\":\"1234567" + escape + "\"}";
            for (String path : new String[]{"/api/auth/register", "/api/auth/login", "/api/admin/auth/login"}) {
                mvc.perform(post(path).contentType("application/json").content(body))
                        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
            }
            for (String field : new String[]{"oldPassword", "newPassword"}) {
                String other = field.equals("oldPassword") ? "newPassword" : "oldPassword";
                mvc.perform(put("/api/users/me/password").header("Authorization", bearer(tokens.issue(2)))
                        .contentType("application/json").content("{\"" + field + "\":\"1234567" + escape
                                + "\",\"" + other + "\":\"password-123\"}"))
                        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
            }
        }
        register("emoji-boundary", "🌸".repeat(18), "同学").andExpect(status().isOk());
        register("emoji-over", "🌸".repeat(18) + "a", "同学").andExpect(status().isBadRequest());
    }

    @Test
    void passwordChangeInvalidatesEveryExistingTokenAndRequiresFreshLogin() throws Exception {
        jdbc.update("UPDATE `user` SET password_hash=? WHERE id=2", passwords.encode("old-password"));
        String old = tokens.issue(2);
        String legacy = legacyToken();
        me(legacy).andExpect(status().isOk());
        changePassword(old, "wrong-password", "new-password").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(40002));
        me(old).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT credential_version FROM `user` WHERE id=2", Long.class)).isZero();
        changePassword(old, "old-password", "new-password").andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT credential_version FROM `user` WHERE id=2", Long.class)).isEqualTo(1);
        me(old).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value(40101));
        me(legacy).andExpect(status().isUnauthorized());
        login("old-password").andExpect(status().isUnauthorized());
        String fresh = data(login("new-password").andExpect(status().isOk())).path("token").asText();
        me(fresh).andExpect(status().isOk());
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=2");
        me(fresh).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40302));
    }

    @Test
    void profileReplacementUpdatesAllFieldsAndClearsOmittedOptionalFields() throws Exception {
        String token = tokens.issue(2);
        replace(token, "{\"nickname\":\"新昵称\",\"avatarUrl\":\"/uploads/avatar.png\",\"bio\":\"校园摄影\",\"tagIds\":[\"2\",\"1\",\"2\"]}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.bio").value("校园摄影"))
                .andExpect(jsonPath("$.data.interests.length()").value(2))
                .andExpect(jsonPath("$.data.interests[0].id").value("1"));
        me(token).andExpect(jsonPath("$.data.username").value("student_a"))
                .andExpect(jsonPath("$.data.avatarUrl").value("/uploads/avatar.png"));
        replace(token, "{\"nickname\":\"清空资料\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bio").isEmpty()).andExpect(jsonPath("$.data.avatarUrl").isEmpty())
                .andExpect(jsonPath("$.data.interests").isEmpty());
    }

    @Test
    void inactiveTagsAndInvalidTypesCannotPartiallyChangeProfile() throws Exception {
        String token = tokens.issue(2);
        replace(token, "{\"nickname\":\"原昵称\",\"bio\":\"原简介\",\"tagIds\":[\"2\"]}").andExpect(status().isOk());
        jdbc.update("UPDATE tag SET status='DISABLED' WHERE id=1");
        for (String body : new String[]{"{\"nickname\":\"变更\",\"tagIds\":[\"1\"]}",
                "{\"nickname\":\"变更\",\"tagIds\":[\"99999\"]}", "{\"nickname\":1}",
                "{\"nickname\":\"变更\",\"tagIds\":[1]}", "{\"nickname\":\"变更\",\"bio\":false}",
                "{\"nickname\":\"变更\",\"avatarUrl\":\"javascript:alert(1)\"}"}) {
            replace(token, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        me(token).andExpect(jsonPath("$.data.nickname").value("原昵称")).andExpect(jsonPath("$.data.bio").value("原简介"))
                .andExpect(jsonPath("$.data.interests[0].id").value("2"));
    }

    @Test
    void publicProfileIncludesRelationshipsWithoutPrivateAccountFields() throws Exception {
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES(2,3),(3,2)");
        jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES(2,3),(3,2)");
        jdbc.update("INSERT INTO user_interest_tag(user_id,tag_id) VALUES(3,2)");
        String token = tokens.issue(2);
        mvc.perform(get("/api/users/3/profile").header("Authorization", bearer(token)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value("3"))
                .andExpect(jsonPath("$.data.username").doesNotExist()).andExpect(jsonPath("$.data.role").doesNotExist())
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist()).andExpect(jsonPath("$.data.credentialVersion").doesNotExist())
                .andExpect(jsonPath("$.data.followingCount").value(1)).andExpect(jsonPath("$.data.followerCount").value(1))
                .andExpect(jsonPath("$.data.friendCount").value(1)).andExpect(jsonPath("$.data.following").value(true))
                .andExpect(jsonPath("$.data.mutual").value(true)).andExpect(jsonPath("$.data.friend").value(true))
                .andExpect(jsonPath("$.data.interests[0].id").value("2"));
        mvc.perform(get("/api/users/2/profile").header("Authorization", bearer(token)))
                .andExpect(jsonPath("$.data.following").value(false)).andExpect(jsonPath("$.data.friend").value(false));
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=3");
        mvc.perform(get("/api/users/3/profile").header("Authorization", bearer(token))).andExpect(status().isNotFound());
        mvc.perform(get("/api/users/99999/profile").header("Authorization", bearer(token))).andExpect(status().isNotFound());
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentRegistrationCannotCreateDuplicateUsernames() throws Exception {
        var executor = java.util.concurrent.Executors.newFixedThreadPool(2);
        var start = new java.util.concurrent.CountDownLatch(1);
        try {
            java.util.concurrent.Callable<Integer> request = () -> {
                start.await();
                return register("concurrent-account", "password-123", "同学").andReturn().getResponse().getStatus();
            };
            var first = executor.submit(request);
            var second = executor.submit(request);
            start.countDown();
            assertThat(java.util.List.of(first.get(10, java.util.concurrent.TimeUnit.SECONDS),
                    second.get(10, java.util.concurrent.TimeUnit.SECONDS))).containsExactlyInAnyOrder(200, 409);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM `user` WHERE username='concurrent-account'", Integer.class)).isEqualTo(1);
        } finally {
            executor.shutdownNow();
            jdbc.update("DELETE FROM `user` WHERE username='concurrent-account'");
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void databaseFailureRollsBackBothProfileAndInterestReplacement() throws Exception {
        JsonNode registered = data(register("rollback-account", "password-123", "原昵称").andExpect(status().isOk()));
        long id = registered.path("user").path("id").asLong();
        String token = registered.path("token").asText();
        replace(token, "{\"nickname\":\"原昵称\",\"bio\":\"原简介\",\"tagIds\":[\"2\"]}").andExpect(status().isOk());
        jdbc.execute("ALTER TABLE user_interest_tag ADD CONSTRAINT test_interest_failure CHECK (tag_id <> 3)");
        try {
            replace(token, "{\"nickname\":\"变更\",\"bio\":\"变更\",\"tagIds\":[\"1\",\"3\"]}")
                    .andExpect(status().isInternalServerError()).andExpect(jsonPath("$.code").value(50001));
            me(token).andExpect(jsonPath("$.data.nickname").value("原昵称"))
                    .andExpect(jsonPath("$.data.bio").value("原简介"))
                    .andExpect(jsonPath("$.data.interests.length()").value(1))
                    .andExpect(jsonPath("$.data.interests[0].id").value("2"));
        } finally {
            jdbc.execute("ALTER TABLE user_interest_tag DROP CONSTRAINT test_interest_failure");
            jdbc.update("DELETE FROM user_interest_tag WHERE user_id=?", id);
            jdbc.update("DELETE FROM `user` WHERE id=?", id);
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentPasswordChangesCannotOverwriteTheFirstSuccessfulChange() throws Exception {
        JsonNode registered = data(register("password-race", "old-password", "同学").andExpect(status().isOk()));
        long id = registered.path("user").path("id").asLong();
        String token = registered.path("token").asText();
        var executor = java.util.concurrent.Executors.newFixedThreadPool(2);
        var start = new java.util.concurrent.CountDownLatch(1);
        try {
            var first = executor.submit(() -> {
                start.await();
                return changePassword(token, "old-password", "first-password").andReturn().getResponse().getStatus();
            });
            var second = executor.submit(() -> {
                start.await();
                return changePassword(token, "old-password", "second-password").andReturn().getResponse().getStatus();
            });
            start.countDown();
            int firstStatus = first.get(10, java.util.concurrent.TimeUnit.SECONDS);
            int secondStatus = second.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(java.util.List.of(firstStatus, secondStatus)).contains(200);
            assertThat(firstStatus == 200 ? secondStatus : firstStatus).isIn(400, 401, 409);
            assertThat(jdbc.queryForObject("SELECT credential_version FROM `user` WHERE id=?", Long.class, id)).isEqualTo(1);
            String winner = firstStatus == 200 ? "first-password" : "second-password";
            String loser = firstStatus == 200 ? "second-password" : "first-password";
            mvc.perform(post("/api/auth/login").contentType("application/json")
                    .content(json.writeValueAsString(Map.of("username", "password-race", "password", winner))))
                    .andExpect(status().isOk());
            mvc.perform(post("/api/auth/login").contentType("application/json")
                    .content(json.writeValueAsString(Map.of("username", "password-race", "password", loser))))
                    .andExpect(status().isUnauthorized());
            me(token).andExpect(status().isUnauthorized());
        } finally {
            executor.shutdownNow();
            jdbc.update("DELETE FROM `user` WHERE id=?", id);
        }
    }

    @Test
    void rejectsMalformedCredentialVersionsAndMissingAccounts() throws Exception {
        for (Object version : new Object[]{"0", -1L, 0.5}) {
            JwtClaimsSet claims = JwtClaimsSet.builder().issuer("moment-sync-account-test").subject("2")
                    .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600)).claim("credential_version", version).build();
            String token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
            me(token).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value(40101));
        }
        JsonNode registered = data(register("vanishing-account", "password-123", "同学").andExpect(status().isOk()));
        jdbc.update("DELETE FROM `user` WHERE id=?", registered.path("user").path("id").asLong());
        me(registered.path("token").asText()).andExpect(status().isUnauthorized());
    }

    private ResultActions register(String username, String password, String nickname) throws Exception {
        return mvc.perform(post("/api/auth/register").contentType("application/json")
                .content(json.writeValueAsString(Map.of("username", username, "password", password, "nickname", nickname))));
    }
    private ResultActions login(String password) throws Exception {
        return mvc.perform(post("/api/auth/login").contentType("application/json")
                .content(json.writeValueAsString(Map.of("username", "student_a", "password", password))));
    }
    private ResultActions changePassword(String token, String oldPassword, String newPassword) throws Exception {
        return mvc.perform(put("/api/users/me/password").header("Authorization", bearer(token)).contentType("application/json")
                .content(json.writeValueAsString(Map.of("oldPassword", oldPassword, "newPassword", newPassword))));
    }
    private ResultActions replace(String token, String body) throws Exception {
        return mvc.perform(put("/api/users/me/profile").header("Authorization", bearer(token)).contentType("application/json").content(body));
    }
    private ResultActions me(String token) throws Exception {
        return mvc.perform(get("/api/users/me").header("Authorization", bearer(token)));
    }
    private String bearer(String token) { return "Bearer " + token; }
    private JsonNode data(ResultActions reply) throws Exception {
        return json.readTree(reply.andReturn().getResponse().getContentAsString()).path("data");
    }
    private String legacyToken() {
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer("moment-sync-account-test").subject("2")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600)).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
