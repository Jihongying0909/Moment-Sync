package com.momentsync.chat;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("moment.chat.websocket")
public record ChatSocketLimits(
        @DefaultValue("1000") int maxConnections,
        @DefaultValue("5") int maxSessionsPerUser,
        @DefaultValue("10000") int authTimeoutMs,
        @DefaultValue("1000") int maintenanceIntervalMs,
        @DefaultValue("16384") int maxPayloadBytes,
        @DefaultValue("65536") int sendBufferBytes,
        @DefaultValue("5000") int sendTimeoutMs) {
    public ChatSocketLimits {
        if (maxConnections <= 0 || maxSessionsPerUser <= 0 || authTimeoutMs <= 0
                || maintenanceIntervalMs <= 0 || maxPayloadBytes <= 0 || sendBufferBytes <= 0 || sendTimeoutMs <= 0) {
            throw new IllegalArgumentException("Chat WebSocket limits must be positive");
        }
    }
}
