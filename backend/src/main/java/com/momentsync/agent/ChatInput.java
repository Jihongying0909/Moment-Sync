package com.momentsync.agent;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;

record ChatInput(String message, List<Turn> history) {
    static ChatInput from(JsonNode body) {
        String message = RequestValues.text(body, "message", 500, true);
        var history = body.path("history");
        if (history.isMissingNode()) return new ChatInput(message, List.of());
        if (!history.isArray() || history.size() > 6) throw ApiException.invalid("history 须为最多 6 条消息");
        var turns = new ArrayList<Turn>();
        for (var item : history) {
            String role = RequestValues.choice(RequestValues.text(item, "role", 10, true),
                    "role", Set.of("user", "assistant"));
            turns.add(new Turn(role, RequestValues.text(item, "content", 1000, true)));
        }
        return new ChatInput(message, List.copyOf(turns));
    }

    record Turn(String role, String content) {}
}
