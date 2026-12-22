package com.momentsync.chat;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

class ChatSceneryPostcardIntegrationTest extends ChatSocketIntegrationFixture {
    private static final String CHATS = "/api/chats/conversations";
    private static final String CONTENT = """
            {"postcardId":"8101","spotId":"99","imageUrl":"forged","blessingText":"forged"}
            """;

    @BeforeEach
    void createPostcard() {
        jdbc.update("""
                INSERT INTO scenery_postcard(id,user_id,spot_id,image_url,blessing_text)
                VALUES(8101,3001,3,'/api/files/images/photo.jpg','一起去看红杉吧')
                """);
    }

    @AfterEach
    void removePostcard() {
        jdbc.update("DELETE FROM scenery_postcard WHERE id=8101 AND user_id=3001");
    }

    @Test
    void postcardUsesTheShanghaiDateAtMidnight() throws Exception {
        var midnight = Clock.fixed(Instant.parse("2026-12-31T16:00:00Z"), ZoneId.of("Asia/Shanghai"));
        var cards = new ChatSceneryPostcards(JdbcClient.create(jdbc), json, midnight);
        assertThat(json.readTree(cards.snapshot(3001, CONTENT)).path("sentDate").asText()).isEqualTo("2027-01-01");
    }

    @Test
    void directChatRejectsForeignAndMalformedCardsBeforeSaving() throws Exception {
        long id = direct();
        String path = CHATS + "/" + id + "/messages";
        assertThat(request("POST", path, 3002, body(CONTENT)).statusCode()).isEqualTo(403);
        for (String invalid : List.of("{}", "[]", CONTENT + "{}", "{\"postcardId\":8101}",
                "{\"postcardId\":\"98\",\"postcardId\":\"8101\"}")) {
            assertThat(request("POST", path, 3001, body(invalid)).statusCode()).isEqualTo(400);
        }
        assertThat(messages.history(3002, id, null, 20).items()).isEmpty();
        var response = request("POST", path, 3001, body(CONTENT));
        assertThat(response.statusCode()).isEqualTo(200);
        assertSnapshot(json.readTree(response.body()).path("data").path("content").asText());
    }

    @Test
    void retryReturnsOriginalPostcardSnapshotEvenAfterAnEdit() throws Exception {
        String path = CHATS + "/" + direct() + "/messages";
        String body = json.writeValueAsString(Map.of("messageType", "POSTCARD",
                "content", CONTENT, "clientMessageId", "card-1"));
        var first = request("POST", path, 3001, body);
        assertThat(first.statusCode()).isEqualTo(200);
        jdbc.update("UPDATE scenery_postcard SET blessing_text='修改后' WHERE id=8101");
        var retry = request("POST", path, 3001, body);
        assertThat(retry.statusCode()).isEqualTo(200);
        assertThat(json.readTree(retry.body()).required("data")).isEqualTo(json.readTree(first.body()).required("data"));
        assertThat(messages.unreadCount(3002)).isOne();
    }

    @Test
    void rejectsDuplicateOuterContentOverHttpAndWebSocket() throws Exception {
        long id = direct();
        String duplicate = """
                {"type":"SEND","conversationId":"%d","messageType":"POSTCARD","content":"{}","content":%s}
                """.formatted(id, json.writeValueAsString(CONTENT));
        var response = request("POST", CHATS + "/" + id + "/messages", 3001, duplicate);
        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(json.readTree(response.body()).path("code").asInt()).isEqualTo(40001);
        try (Client sender = auth(3001)) {
            sender.raw(duplicate);
            assertThat(sender.await("ERROR").path("code").asInt()).isEqualTo(40001);
            sender.assertAbsent("ACK");
        }
        assertThat(messages.history(3002, id, null, 20).items()).isEmpty();
    }

    @Test
    void groupSocketHistoryAndSummaryShareTheSameServerSnapshot() throws Exception {
        String id = conversations.createGroup(3001, "明信片", List.of(3002L, 3003L)).id();
        try (Client sender = auth(3001); Client recipient = auth(3002)) {
            sender.send(Map.of("type", "SEND", "conversationId", id, "messageType", "POSTCARD", "content", CONTENT));
            var ack = sender.await("ACK").path("data");
            assertThat(ack.path("messageType").asText()).isEqualTo("POSTCARD");
            String content = ack.path("content").asText();
            assertSnapshot(content);
            assertThat(recipient.await("MESSAGE").path("data").path("content").asText()).isEqualTo(content);
            var history = request("GET", CHATS + "/" + id + "/messages", 3002, null);
            var list = request("GET", CHATS, 3002, null);
            assertThat(json.readTree(history.body()).at("/data/items/0/content").asText()).isEqualTo(content);
            assertThat(json.readTree(list.body()).at("/data/items/0/lastMessage/content").asText()).isEqualTo(content);
        }
    }

    private String body(String content) throws Exception {
        return json.writeValueAsString(Map.of("messageType", "POSTCARD", "content", content));
    }

    private void assertSnapshot(String content) throws Exception {
        var card = json.readTree(content);
        assertThat(card.path("sentDate").asText()).matches("[0-9]{4}-[0-9]{2}-[0-9]{2}");
        assertThat(card).isEqualTo(json.valueToTree(Map.of(
                "postcardId", "8101", "spotId", "3", "spotName", "杜鹃山落羽杉", "campus", "YUEHAI",
                "imageUrl", "/api/files/images/photo.jpg", "blessingText", "一起去看红杉吧",
                "stampLabel", "杉红", "sentDate", card.path("sentDate").asText())));
    }
}
