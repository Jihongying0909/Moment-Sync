package com.momentsync.chat;

import java.time.Clock;
import java.time.LocalDate;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import com.momentsync.web.ApiException;
import com.momentsync.web.StrictJsonBody;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
class ChatSceneryPostcards {
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final ObjectReader cardReader;
    private final Clock clock;

    ChatSceneryPostcards(JdbcClient jdbc, ObjectMapper json, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.cardReader = StrictJsonBody.reader(json);
        this.clock = clock;
    }

    // A postcard is a snapshot of the sender's own work, unlike a live POST_CARD reference.
    String snapshot(long sender, String content) {
        long id = postcardId(content);
        return jdbc.sql("""
                SELECT p.id, p.spot_id, p.image_url, p.blessing_text, s.name, s.campus, s.stamp_label
                FROM scenery_postcard p JOIN scenery_spot s ON s.id=p.spot_id
                WHERE p.id=:id AND p.user_id=:sender
                """).param("id", id).param("sender", sender)
                .query((rs, row) -> json.createObjectNode()
                        .put("postcardId", rs.getString("id"))
                        .put("spotId", rs.getString("spot_id"))
                        .put("spotName", rs.getString("name"))
                        .put("campus", rs.getString("campus"))
                        .put("imageUrl", rs.getString("image_url"))
                        .put("blessingText", rs.getString("blessing_text"))
                        .put("stampLabel", rs.getString("stamp_label"))
                        .put("sentDate", LocalDate.now(clock).toString()).toString())
                .optional().orElseThrow(() -> new ApiException(403, 40301, "只能寄送自己的明信片"));
    }

    private long postcardId(String content) {
        if (content == null || content.isBlank() || content.length() > 8192) {
            throw ApiException.invalid("明信片内容无效");
        }
        try {
            var id = cardReader.readTree(content).path("postcardId");
            return ChatInput.id(id.textValue());
        } catch (JsonProcessingException ex) {
            throw ApiException.invalid("明信片内容必须是合法的 JSON 对象");
        }
    }
}
