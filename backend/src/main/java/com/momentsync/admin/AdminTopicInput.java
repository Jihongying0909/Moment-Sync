package com.momentsync.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.RequestValues;

record AdminTopicInput(String name, String description) {
    static AdminTopicInput from(JsonNode body) {
        return new AdminTopicInput(RequestValues.text(body, "name", 30, true),
                RequestValues.optional(RequestValues.text(body, "description", 255, false)));
    }
}
