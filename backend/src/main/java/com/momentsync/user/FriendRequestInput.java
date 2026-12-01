package com.momentsync.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;

record FriendRequestInput(long receiverId, String message) {
    static FriendRequestInput from(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw ApiException.invalid("请求体必须为 JSON 对象");
        }
        JsonNode receiver = body.get("receiverId");
        if (receiver == null || !receiver.isTextual() || !receiver.textValue().matches("[1-9][0-9]{0,18}")) {
            throw ApiException.invalid("receiverId 必须为正整数的字符串");
        }
        long receiverId;
        try {
            receiverId = Long.parseLong(receiver.textValue());
        } catch (NumberFormatException exception) {
            throw ApiException.invalid("receiverId 超出 BIGINT 范围");
        }
        JsonNode message = body.get("message");
        if (message != null && !message.isNull() && !message.isTextual()) {
            throw ApiException.invalid("message 必须为字符串");
        }
        return new FriendRequestInput(receiverId, message == null || message.isNull() ? null : message.textValue());
    }
}
