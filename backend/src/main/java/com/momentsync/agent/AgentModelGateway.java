package com.momentsync.agent;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Component;

@Component
public class AgentModelGateway {
    private final ModelClient model;

    AgentModelGateway(ModelClient model) {
        this.model = model;
    }

    public JsonNode completeFast(String system, Object input, String unavailableMessage) {
        return model.completeFast(system, input, unavailableMessage);
    }
}
