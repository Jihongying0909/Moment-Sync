package com.momentsync.agent;

import java.util.List;
import java.util.Map;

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

    public String completeText(String system, List<Map<String, Object>> historyMessages, String userMessage,
            String unavailableMessage) {
        return model.completeText(system, historyMessages, userMessage, unavailableMessage);
    }

    public ToolLoopResult chatWithTools(String system, List<Map<String, Object>> historyMessages, String userMessage,
            List<ToolSpec> tools, ToolExecutor executor, int maxRounds, String unavailableMessage) {
        return chatWithTools(system, historyMessages, userMessage, tools, executor, maxRounds, false,
                unavailableMessage);
    }

    public ToolLoopResult chatWithTools(String system, List<Map<String, Object>> historyMessages, String userMessage,
            List<ToolSpec> tools, ToolExecutor executor, int maxRounds, boolean requireToolFirst,
            String unavailableMessage) {
        List<ModelClient.ToolSpec> specs = tools.stream()
                .map(t -> new ModelClient.ToolSpec(t.name(), t.description(), t.parameters()))
                .toList();
        ModelClient.ToolLoopResult result = model.chatWithTools(
                system, historyMessages, userMessage, specs, executor::execute, maxRounds, requireToolFirst,
                unavailableMessage);
        return new ToolLoopResult(result.content(), result.toolsUsed());
    }

    public static String sanitizePlainReply(String raw) {
        return ModelClient.sanitizePlainReply(raw);
    }

    public static String stripJsonFence(String raw) {
        return ModelClient.stripJsonFence(raw);
    }

    public record ToolSpec(String name, String description, Map<String, Object> parameters) {}

    @FunctionalInterface
    public interface ToolExecutor {
        String execute(String name, JsonNode arguments);
    }

    public record ToolLoopResult(String content, List<String> toolsUsed) {}
}
