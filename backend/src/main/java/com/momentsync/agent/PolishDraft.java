package com.momentsync.agent;

import java.util.LinkedHashSet;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;

record PolishDraft(String title, String content, String mood, String campusLocation, List<String> tagIds) {
    static PolishDraft from(JsonNode body) {
        String title = RequestValues.text(body, "title", 100, false);
        String content = RequestValues.text(body, "content", 2_000, false);
        if (title.isEmpty() && content.isEmpty()) throw ApiException.invalid("标题或正文至少填写一项");
        return new PolishDraft(title, content, RequestValues.text(body, "mood", 30, false),
                RequestValues.text(body, "campusLocation", 100, false), tags(body.path("tagIds")));
    }

    private static List<String> tags(JsonNode node) {
        if (node.isMissingNode()) return List.of();
        if (!node.isArray() || node.size() > 5) throw ApiException.invalid("tagIds 须为最多 5 项的字符串数组");
        var ids = new LinkedHashSet<String>();
        node.forEach(item -> ids.add(Long.toString(RequestValues.stringId(item))));
        return List.copyOf(ids);
    }
}
