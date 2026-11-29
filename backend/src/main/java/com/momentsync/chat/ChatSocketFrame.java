package com.momentsync.chat;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
record ChatSocketFrame(String type, String requestId, int code, String message, Object data) {
    static ChatSocketFrame success(String type, String requestId, Object data) {
        return new ChatSocketFrame(type, requestId, 0, "成功", data);
    }

    static ChatSocketFrame error(String requestId, int code, String message) {
        return new ChatSocketFrame("ERROR", requestId, code, message, null);
    }
}
