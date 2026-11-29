package com.momentsync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.auth.JwtTokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInfo;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Bounded deterministic input generation, not a coverage-guided fuzzer or a shrinking PBT engine. */
@SpringBootTest(properties = {
        "moment.auth.secret=test-only-fixed-secret-for-local-adversarial-tests",
        "moment.auth.issuer=moment-security-test"
})
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SecurityAdversarialIntegrationTest {
    private static final String SECRET = "test-only-fixed-secret-for-local-adversarial-tests";
    private static final long SEED = 0x600120261129L;
    private static final List<String> TABLES = List.of("`user`", "user_interest_tag", "user_follow",
            "friendship", "friend_request", "notification", "chat_conversation", "chat_member", "chat_message");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    private final Map<Long, String> ownedUsers = new LinkedHashMap<>();
    private int requests;
    private int generated;
    private int totalRequests;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv().getOrDefault("SECURITY_TEST_DB_URL",
                "jdbc:h2:mem:security_adversarial;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        if (!url.startsWith("jdbc:h2:mem:") && !url.matches("jdbc:mysql://[^/]+/moment_week2_test_[a-zA-Z0-9_]+(?:\\?.*)?")) {
            throw new IllegalArgumentException("Use a dedicated moment_week2_test_* database for security tests");
        }
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("SECURITY_TEST_DB_USER", "sa"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("SECURITY_TEST_DB_PASSWORD", ""));
    }

    @BeforeAll
    void schemaOnly() throws Exception {
        String sql = Files.readString(Path.of("../database/schema.sql"))
                .replaceAll("(?is)CREATE DATABASE.*?;", "").replaceAll("(?im)^USE .*?;", "");
        for (String statement : sql.split(";")) if (!statement.isBlank()) jdbc.execute(statement);
    }

    @BeforeEach
    void ownUsers() {
        requests = 0;
        generated = 0;
        assertThat(ownedUsers).as("previous fixture ownership must be released").isEmpty();
        // Complete the read-only preflight before acquiring any IDs. Failed setup owns nothing.
        for (long id = 6001; id <= 6006; id++) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM `user` WHERE id=? OR username=?", Integer.class, id, "security-test-" + id))
                    .as("reserved security fixture ID %s and username must be unused", id).isZero();
        }
        for (long id = 6001; id <= 6006; id++) {
            String username = "security-test-" + id;
            jdbc.update("INSERT INTO `user`(id,username,password_hash,nickname,role,status,bio) VALUES(?,?,'unusable-test-hash',?,'USER','ACTIVE',?)",
                    id, username, "同学" + id, "private-account-marker-" + id);
            ownedUsers.put(id, username);
        }
        jdbc.update("INSERT INTO friendship(user_id,friend_id) VALUES(6001,6002),(6002,6001)");
    }

    @AfterEach
    void cleanOwnRowsAndReport(TestInfo test) {
        System.out.printf("ADVERSARIAL seed=%d test=%s generated=%d requests=%d totalRequests=%d%n",
                SEED, test.getDisplayName(), generated, requests, totalRequests);
        cleanOwnRows();
    }

    private void cleanOwnRows() {
        // In particular, JUnit also invokes @AfterEach when @BeforeEach preflight fails.
        if (ownedUsers.isEmpty()) return;
        for (var user : ownedUsers.entrySet()) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM `user` WHERE id=? AND username=?", Integer.class, user.getKey(), user.getValue()))
                    .as("cleanup must still own exact account %s", user.getKey()).isEqualTo(1);
        }
        for (long user : ownedUsers.keySet()) {
            List<Long> conversations = jdbc.queryForList("SELECT c.id FROM chat_conversation c WHERE c.owner_id=? OR EXISTS(SELECT 1 FROM chat_member m WHERE m.conversation_id=c.id AND m.user_id=?)", Long.class, user, user);
            for (long id : conversations) {
                jdbc.update("DELETE FROM chat_message WHERE conversation_id=?", id);
                jdbc.update("DELETE FROM chat_member WHERE conversation_id=?", id);
                jdbc.update("DELETE FROM chat_conversation WHERE id=?", id);
            }
            jdbc.update("DELETE FROM notification WHERE user_id=? OR actor_id=?", user, user);
            jdbc.update("DELETE FROM friend_request WHERE sender_id=? OR receiver_id=?", user, user);
            jdbc.update("DELETE FROM friendship WHERE user_id=? OR friend_id=?", user, user);
            jdbc.update("DELETE FROM user_follow WHERE follower_id=? OR followee_id=?", user, user);
            jdbc.update("DELETE FROM user_interest_tag WHERE user_id=?", user);
        }
        for (var user : ownedUsers.entrySet()) jdbc.update("DELETE FROM `user` WHERE id=? AND username=?", user.getKey(), user.getValue());
        ownedUsers.clear();
    }

    @Test
    void failedPreflightAtTheLastReservedIdAcquiresNothingAndCleanupPreservesExistingRows() {
        jdbc.update("DELETE FROM friendship WHERE user_id IN (6001,6002)");
        for (long id = 6001; id <= 6005; id++) {
            jdbc.update("DELETE FROM `user` WHERE id=? AND username=?", id, ownedUsers.get(id));
            ownedUsers.remove(id);
        }
        var before = state();
        var failedFixture = new SecurityAdversarialIntegrationTest();
        failedFixture.jdbc = jdbc;
        assertThatThrownBy(failedFixture::ownUsers).isInstanceOf(AssertionError.class)
                .hasMessageContaining("6006");
        assertThat(failedFixture.ownedUsers).isEmpty();
        failedFixture.cleanOwnRows();
        assertThat(state()).as("failed preflight and cleanup must leave preexisting ID 6006 and every other row unchanged").isEqualTo(before);
    }

    @Test
    void malformedTokensAndUnsignedHeaderPayloadMutationsCannotAuthenticate() throws Exception {
        Random random = new Random(SEED);
        String valid = tokens.issue(6001);
        String[] segments = valid.split("\\.");
        List<String> headers = new ArrayList<>(List.of("", "Bearer", "Bearer ", "Basic " + valid,
                "Bearer a.b.c", "Bearer " + valid + ".extra", "Bearer " + valid + ",Bearer " + valid));
        for (String header : List.of("{\"alg\":\"none\"}", "{\"alg\":\"HS512\"}",
                "{\"alg\":{\"nested\":true}}", "{\"alg\":\"RS256\",\"jku\":\"http://127.0.0.1/never-fetch\"}")) {
            headers.add("Bearer " + base64(header) + "." + segments[1] + "." + segments[2]);
        }
        headers.add("Bearer " + segments[0] + "." + base64("{\"sub\":\"6002\",\"role\":\"ADMIN\"}") + "." + segments[2]);
        headers.add("Bearer " + segments[0] + "." + segments[1] + "." + (segments[2].charAt(0) == 'A' ? 'B' : 'A') + segments[2].substring(1));
        for (int i = 0; i < 32; i++) {
            byte[] bytes = new byte[1 + random.nextInt(96)];
            random.nextBytes(bytes);
            headers.add("Bearer " + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes) + ".e30.invalid");
        }
        long expires = java.time.Instant.now().plusSeconds(600).getEpochSecond();
        String claims = "{\"iss\":\"moment-security-test\",\"sub\":\"6001\",\"exp\":" + expires;
        headers.add("Bearer " + signed(claims + ",\"credential_version\":0}", "different-local-test-signing-key-at-least-32-bytes"));
        headers.add("Bearer " + signed(claims.replace("moment-security-test", "foreign-issuer") + "}", SECRET));
        headers.add("Bearer " + signed("{\"iss\":\"moment-security-test\",\"sub\":\"6001\"}", SECRET));
        headers.add("Bearer " + signed(claims + ",\"credential_version\":null}", SECRET));
        headers.add("Bearer " + signed(claims + ",\"credential_version\":9223372036854775808}", SECRET));
        var before = state();
        for (int i = 0; i < headers.size(); i++) {
            generated++;
            JsonNode reply = request(get("/api/users/me").header("Authorization", headers.get(i)), 401, "JWT case=" + i);
            assertThat(reply.path("code").asInt()).isEqualTo(40101);
            assertThat(reply.path("data").isNull()).isTrue();
            assertThat(state()).as("JWT case=%s leaves all rows unchanged", i).isEqualTo(before);
        }
    }

    @Test
    void registrationAndProfileMassAssignmentNeverGrantAuthorityOrChangeAnotherOwner() throws Exception {
        for (int i = 0; i < 3; i++) {
            generated++;
            var body = new LinkedHashMap<String, Object>();
            body.put("username", "security-test-reg-" + i);
            body.put("password", "local-test-password");
            body.put("nickname", "本地测试");
            body.put("role", List.of("ADMIN", "ROLE_ADMIN", Map.of("name", "ADMIN")).get(i));
            body.put("status", List.of("DISABLED", "DELETED", Map.of("name", "DISABLED")).get(i));
            body.put("id", "6002");
            body.put("admin", true);
            body.put("authorities", List.of("ROLE_ADMIN"));
            body.put("credential_version", 999);
            String username = body.get("username").toString();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM `user` WHERE username=?", Integer.class, username)).isZero();
            JsonNode reply = request(post("/api/auth/register").contentType("application/json").content(json.writeValueAsString(body)), 200, "registration spoof=" + i).path("data");
            long id = reply.path("user").path("id").asLong();
            assertThat(jdbc.queryForObject("SELECT username FROM `user` WHERE id=?", String.class, id)).isEqualTo(username);
            ownedUsers.put(id, username);
            assertThat(id).isGreaterThan(6006);
            assertThat(reply.path("user").path("role").asText()).isEqualTo("USER");
            assertThat(jdbc.queryForMap("SELECT role,status,credential_version FROM `user` WHERE id=?", id))
                    .containsEntry("role", "USER").containsEntry("status", "ACTIVE");
            assertThat(jdbc.queryForObject("SELECT credential_version FROM `user` WHERE id=?", Long.class, id)).isZero();
            request(get("/api/admin/users").header("Authorization", "Bearer " + reply.path("token").asText()), 403, "registered user cannot become admin");
        }
        var other = jdbc.queryForList("SELECT * FROM `user` WHERE id=6002");
        request(as(put("/api/users/me/profile"), 6001).content("{\"nickname\":\"only me\",\"id\":\"6002\",\"userId\":\"6002\",\"role\":\"ADMIN\",\"credentialVersion\":999}"), 200, "profile owner spoof");
        assertThat(jdbc.queryForList("SELECT * FROM `user` WHERE id=6002")).isEqualTo(other);
        assertThat(jdbc.queryForObject("SELECT role FROM `user` WHERE id=6001", String.class)).isEqualTo("USER");
        request(as(get("/api/admin/users"), 6001), 403, "profile cannot elevate role");
    }

    @Test
    void senderAndOwnerSpoofsStayBoundToTheAuthenticatedActor() throws Exception {
        long group = request(as(post("/api/chats/conversations"), 6001).content("{\"type\":\"GROUP\",\"name\":\"security-test-group\",\"memberIds\":[\"6002\"],\"ownerId\":\"6003\",\"userId\":\"6003\",\"role\":\"OWNER\"}"), 200, "group owner spoof").path("data").path("id").asLong();
        assertThat(jdbc.queryForObject("SELECT owner_id FROM chat_conversation WHERE id=?", Long.class, group)).isEqualTo(6001);
        Random random = new Random(SEED);
        for (int i = 0; i < 12; i++) {
            generated++;
            long spoofed = 6002 + random.nextInt(5);
            String text = "attribution-" + i;
            request(as(post(chat(group) + "/messages"), 6001).content(json.writeValueAsString(Map.of("messageType", "TEXT", "content", text,
                    "senderId", Long.toString(spoofed), "userId", Long.toString(spoofed), "sender", Map.of("id", spoofed, "role", "ADMIN")))), 200, "sender spoof=" + i);
            assertThat(jdbc.queryForObject("SELECT sender_id FROM chat_message WHERE conversation_id=? AND content=?", Long.class, group, text)).isEqualTo(6001);
        }
        rejected(as(patch(chat(group) + "/members"), 6002).content("{\"name\":\"stolen\",\"ownerId\":\"6002\",\"role\":\"OWNER\"}"), 403, "member cannot spoof owner");
        JsonNode request = request(as(post("/api/friends/requests"), 6001).content("{\"receiverId\":\"6003\",\"senderId\":\"6002\",\"message\":\"actor-bound\"}"), 200, "friend sender spoof");
        long id = request.path("data").path("id").asLong();
        assertThat(jdbc.queryForObject("SELECT sender_id FROM friend_request WHERE id=?", Long.class, id)).isEqualTo(6001);
        assertThat(jdbc.queryForObject("SELECT actor_id FROM notification WHERE target_type='FRIEND_REQUEST' AND target_id=?", Long.class, id)).isEqualTo(6001);
    }

    @Test
    void generatedInvalidTypesIdsUnicodeAndNestedJsonCannotPartiallyMutateState() throws Exception {
        long direct = openDirect();
        Random random = new Random(SEED);
        List<Object> wrongTypes = List.of(true, 12, List.of("nested"), Map.of("ownerId", "6002"));
        for (int i = 0; i < 24; i++) {
            generated += 3;
            Object value = wrongTypes.get(random.nextInt(wrongTypes.size()));
            String profile = json.writeValueAsString(i % 3 == 0 ? Map.of("nickname", "😀".repeat(51 + random.nextInt(12)))
                    : Map.of("nickname", "must not persist", "tagIds", List.of(value)));
            rejected(as(put("/api/users/me/profile"), 6001).content(profile), 400, "profile generated=" + i);
            String message = json.writeValueAsString(i % 3 == 0 ? Map.of("messageType", "TEXT", "content", "𠮷".repeat(2001 + random.nextInt(12)))
                    : Map.of("messageType", "TEXT", "content", value));
            rejected(as(post(chat(direct) + "/messages"), 6001).content(message), 400, "message generated=" + i);
            String friend = json.writeValueAsString(i % 3 == 0 ? Map.of("receiverId", "6003", "message", "😀".repeat(201 + random.nextInt(12)))
                    : Map.of("receiverId", value, "message", "must not persist"));
            rejected(as(post("/api/friends/requests"), 6001).content(friend), 400, "friend generated=" + i);
        }
        List<String> ids = new ArrayList<>(List.of("0", "-1", "01", "+6002", "6002 ", "６００２", "6e3", "1 OR 1=1", "9223372036854775808"));
        for (int i = 0; i < 12; i++) ids.add("9" + Long.toUnsignedString(random.nextLong()) + "999");
        for (String id : ids) {
            generated++;
            rejected(as(post("/api/chats/conversations"), 6001).content(json.writeValueAsString(Map.of("type", "DIRECT", "userId", id))), 400, "invalid ID=" + id);
        }
        String nested = "{\"id\":".repeat(24) + "\"6002\"" + "}".repeat(24);
        for (String body : List.of("{\"nickname\":" + nested + "}")) {
            generated++;
            rejected(as(put("/api/users/me/profile"), 6001).content(body), 400, "nested/trailing JSON");
        }
    }

    @Test
    void concatenatedJsonDocumentsAreRejectedBeforeAnyEndpointCanMutateState() throws Exception {
        long direct = openDirect();
        generated += 4;
        rejected(post("/api/auth/register").contentType("application/json")
                .content("{\"username\":\"security-test-trailing\",\"password\":\"local-test-password\",\"nickname\":\"test\"}{}"), 400, "register trailing JSON");
        rejected(post("/api/auth/login").contentType("application/json")
                .content("{\"username\":\"security-test-6001\",\"password\":\"local-test-password\"}{}"), 400, "login trailing JSON");
        rejected(as(put("/api/users/me/profile"), 6001).content("{\"nickname\":\"changed\"}{}"), 400, "profile trailing JSON regression");
        rejected(as(post(chat(direct) + "/messages"), 6001)
                .content("{\"messageType\":\"TEXT\",\"content\":\"must not persist\"}{}"), 400, "chat trailing JSON");
    }

    @Test
    void sqlLookingTextIsStoredLiterallyWithoutChangingSchemaOrOtherAccounts() throws Exception {
        long direct = openDirect();
        var schema = schemaColumns();
        var others = jdbc.queryForList("SELECT * FROM `user` WHERE id<>6001 ORDER BY id");
        int users = jdbc.queryForObject("SELECT COUNT(*) FROM `user`", Integer.class);
        List<String> attacks = List.of("' OR '1'='1", "'; DROP TABLE friendship; --", "x'); DELETE FROM `user`; --",
                "UNION SELECT password_hash FROM `user`", "\\'; UPDATE `user` SET role='ADMIN';#", "😀中𠮷\u202E' OR 1=1 --");
        for (int i = 0; i < attacks.size(); i++) {
            generated++;
            String text = attacks.get(i);
            request(as(put("/api/users/me/profile"), 6001).content(json.writeValueAsString(Map.of("nickname", text, "bio", text))), 200, "SQL-looking profile=" + i);
            assertThat(jdbc.queryForObject("SELECT bio FROM `user` WHERE id=6001", String.class)).isEqualTo(text);
            JsonNode sent = request(as(post(chat(direct) + "/messages"), 6001).content(json.writeValueAsString(Map.of("messageType", "TEXT", "content", text))), 200, "SQL-looking chat=" + i).path("data");
            assertThat(jdbc.queryForObject("SELECT content FROM chat_message WHERE id=? AND sender_id=6001", String.class, sent.path("id").asLong())).isEqualTo(text);
            JsonNode history = request(as(get(chat(direct) + "/messages"), 6002), 200, "literal text visible to peer");
            assertThat(history.path("data").path("items").get(0).path("content").asText()).isEqualTo(text);
            assertThat(jdbc.queryForList("SELECT * FROM `user` WHERE id<>6001 ORDER BY id")).isEqualTo(others);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM `user`", Integer.class)).isEqualTo(users);
            assertThat(jdbc.queryForObject("SELECT role FROM `user` WHERE id=6001", String.class)).isEqualTo("USER");
            assertThat(schemaColumns()).isEqualTo(schema);
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM friendship WHERE user_id IN (6001,6002)", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM chat_message WHERE conversation_id=?", Integer.class, direct)).isEqualTo(attacks.size());
    }

    @Test
    void crossUserDecisionsHistoryReadsAndReadAllNeverExposeOrMutateForeignState() throws Exception {
        long direct = openDirect();
        long message = request(as(post(chat(direct) + "/messages"), 6001).content("{\"messageType\":\"TEXT\",\"content\":\"private-chat-canary\"}"), 200, "private chat fixture").path("data").path("id").asLong();
        long friend = request(as(post("/api/friends/requests"), 6001).content("{\"receiverId\":\"6003\",\"message\":\"private-request-canary\"}"), 200, "private friend fixture").path("data").path("id").asLong();
        for (long user : List.of(6001L, 6002L, 6004L, 6005L, 6006L)) {
            for (String action : List.of("ACCEPT", "REJECT")) {
                generated++;
                rejected(as(patch("/api/friends/requests/" + friend), user).content(json.writeValueAsString(Map.of("action", action, "receiverId", "6003", "userId", "6003"))), 403, "foreign friend decision actor=" + user);
            }
        }
        for (long user = 6003; user <= 6006; user++) {
            generated += 4;
            rejected(as(get(chat(direct) + "/messages?beforeId=" + (message + 1)), user), 403, "foreign history actor=" + user);
            rejected(as(get(chat(direct) + "/members"), user), 403, "foreign roster actor=" + user);
            rejected(as(put(chat(direct) + "/messages"), user).content(json.writeValueAsString(Map.of("lastReadMessageId", Long.toString(message), "userId", "6002"))), 403, "foreign read actor=" + user);
            rejected(as(post(chat(direct) + "/messages"), user).content("{\"messageType\":\"TEXT\",\"content\":\"intrusion\",\"senderId\":\"6001\"}"), 403, "foreign send actor=" + user);
        }
        jdbc.update("INSERT INTO notification(user_id,actor_id,type,content) VALUES(6002,6001,'FOLLOW','foreign-notification-canary'),(6004,6001,'FOLLOW','own-notification')");
        var foreign = jdbc.queryForList("SELECT * FROM notification WHERE user_id<>6004 ORDER BY id");
        JsonNode listing = request(as(get("/api/notifications?userId=6002&ownerId=6002"), 6004), 200, "foreign notification list spoof");
        assertThat(listing.toString()).doesNotContain("foreign-notification-canary", "private-request-canary", "security-test-6002", "password_hash");
        request(as(put("/api/notifications/read-all?userId=6002&ownerId=6002"), 6004).content("{\"userId\":\"6002\",\"ownerId\":\"6002\"}"), 200, "read-all owner spoof");
        assertThat(jdbc.queryForList("SELECT * FROM notification WHERE user_id<>6004 ORDER BY id")).isEqualTo(foreign);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM notification WHERE user_id=6004 AND is_read=0", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT status FROM friend_request WHERE id=?", String.class, friend)).isEqualTo("PENDING");
        assertThat(jdbc.queryForObject("SELECT last_read_message_id FROM chat_member WHERE conversation_id=? AND user_id=6002", Long.class, direct)).isZero();
    }

    private long openDirect() throws Exception {
        return request(as(post("/api/chats/conversations"), 6001).content("{\"type\":\"DIRECT\",\"userId\":\"6002\"}"), 200, "direct fixture").path("data").path("id").asLong();
    }

    private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, long user) {
        return request.header("Authorization", "Bearer " + tokens.issue(user)).contentType("application/json");
    }

    private JsonNode request(MockHttpServletRequestBuilder request, int expected, String caseName) throws Exception {
        requests++;
        assertThat(++totalRequests).as("bounded local HTTP request budget").isLessThanOrEqualTo(500);
        var reply = mvc.perform(request).andReturn().getResponse();
        assertThat(reply.getStatus()).as("seed=%s %s response=%s", SEED, caseName, reply.getContentAsString()).isEqualTo(expected);
        return json.readTree(reply.getContentAsString());
    }

    private void rejected(MockHttpServletRequestBuilder request, int expected, String caseName) throws Exception {
        var before = state();
        JsonNode reply = request(request, expected, caseName);
        assertThat(reply.path("data").isNull()).as("seed=%s %s must not return private data", SEED, caseName).isTrue();
        assertThat(reply.toString()).doesNotContain("private-chat-canary", "private-request-canary", "private-account-marker", "password_hash", "credential_version");
        assertThat(state()).as("seed=%s %s cannot change rows or ownership", SEED, caseName).isEqualTo(before);
    }

    private Map<String, List<Map<String, Object>>> state() {
        var result = new LinkedHashMap<String, List<Map<String, Object>>>();
        for (String table : TABLES) {
            String order = switch (table) {
                case "user_interest_tag" -> "user_id,tag_id";
                case "user_follow" -> "follower_id,followee_id";
                case "friendship" -> "user_id,friend_id";
                case "chat_member" -> "conversation_id,user_id";
                default -> "id";
            };
            result.put(table, jdbc.queryForList("SELECT * FROM " + table + " ORDER BY " + order));
        }
        return result;
    }

    private List<String> schemaColumns() throws Exception {
        List<String> columns = new ArrayList<>();
        try (var connection = jdbc.getDataSource().getConnection();
                var rows = connection.getMetaData().getColumns(connection.getCatalog(), null, "%", "%")) {
            while (rows.next()) columns.add(rows.getString("TABLE_NAME") + ":" + rows.getString("COLUMN_NAME") + ":" + rows.getString("TYPE_NAME") + ":" + rows.getInt("NULLABLE"));
        }
        assertThat(columns).isNotEmpty();
        return columns.stream().sorted().toList();
    }

    private static String signed(String claims, String secret) throws Exception {
        String unsigned = base64("{\"alg\":\"HS256\"}") + "." + base64(claims);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return unsigned + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(unsigned.getBytes(StandardCharsets.UTF_8)));
    }

    private static String chat(long id) { return "/api/chats/conversations/" + id; }
    private static String base64(String text) { return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8)); }
}
