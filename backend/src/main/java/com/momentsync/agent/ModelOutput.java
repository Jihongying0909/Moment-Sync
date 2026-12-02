package com.momentsync.agent;

import com.fasterxml.jackson.databind.JsonNode;

record ModelOutput(JsonNode data, String unavailable) {
    String text(String key, int maxLength) {
        var node = data.path(key);
        if (node.isMissingNode() || node.isNull()) return "";
        if (!node.isTextual()) throw ModelClient.unavailable(unavailable);
        String value = node.textValue().strip();
        if (value.codePointCount(0, value.length()) > maxLength) throw ModelClient.unavailable(unavailable);
        return value;
    }
}
