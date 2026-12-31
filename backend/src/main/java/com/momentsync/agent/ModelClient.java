package com.momentsync.agent;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Component
class ModelClient {
    private static final int MAX_TOOL_CALLS_PER_ROUND = 4;
    private static final Pattern SOURCE_TAG = Pattern.compile("\\s*[\\[【]\\s*来源[：:][^\\]】]*[a-z_]+[^\\]】]*[\\]】]");
    private static final Pattern MD_HEADING = Pattern.compile("(?m)^#{1,6}\\s+");
    private static final Pattern MD_BOLD_STAR = Pattern.compile("\\*\\*([^\\n*]+)\\*\\*");
    private static final Pattern MD_BOLD_UNDER = Pattern.compile("__([^\\n_]+)__");
    private static final Pattern MD_INLINE_CODE = Pattern.compile("`([^\\n`]+)`");
    private static final Pattern MD_TABLE_SEP = Pattern.compile("^\\s*\\|[\\s:\\-|]+\\|\\s*$");
    private static final Pattern MD_TABLE_ROW = Pattern.compile("^\\s*\\|(.+)\\|\\s*$");
    private static final Pattern EXCESS_NEWLINES = Pattern.compile("\\n{3,}");

    private final RestClient client;
    private final RestClient fastClient;
    private final URI endpoint;
    private final String key;
    private final String model;
    private final ObjectMapper json;

    ModelClient(RestClient.Builder builder, ObjectMapper json,
            @Value("${LLM_BASE_URL:}") String baseUrl, @Value("${LLM_API_KEY:}") String key,
            @Value("${LLM_MODEL:}") String model,
            @Value("${LLM_TIMEOUT_SECONDS:35}") int timeoutSeconds,
            @Value("${LLM_FAST_TIMEOUT_SECONDS:20}") int fastTimeoutSeconds) {
        int mainTimeout = Math.max(5, Math.min(90, timeoutSeconds));
        int fastTimeout = Math.max(3, Math.min(60, fastTimeoutSeconds));

        var requestFactory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build());
        requestFactory.setReadTimeout(Duration.ofSeconds(mainTimeout));
        client = builder.clone().requestFactory(requestFactory).build();

        var fastFactory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build());
        fastFactory.setReadTimeout(Duration.ofSeconds(fastTimeout));
        fastClient = builder.clone().requestFactory(fastFactory).build();

        endpoint = completionEndpoint(baseUrl);
        this.key = key.strip();
        this.model = model.strip();
        this.json = json;
    }

    void requireConfigured(String unavailableMessage) {
        if (endpoint == null || key.isBlank() || model.isBlank()) throw unavailable(unavailableMessage);
    }

    JsonNode complete(String system, Object input, String unavailableMessage) {
        return complete(client, system, input, unavailableMessage, false);
    }

    JsonNode completeFast(String system, Object input, String unavailableMessage) {
        return complete(fastClient, system, input, unavailableMessage, true);
    }

    String completeText(String system, List<Map<String, Object>> historyMessages, String userMessage,
            String unavailableMessage) {
        requireConfigured(unavailableMessage);
        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", system));
        if (historyMessages != null) {
            for (Map<String, Object> turn : historyMessages) {
                Object role = turn.get("role");
                Object content = turn.get("content");
                if (role != null && content != null) {
                    messages.add(Map.of("role", role.toString(), "content", content.toString()));
                }
            }
        }
        messages.add(Map.of("role", "user", "content", userMessage));
        try {
            JsonNode message = invoke(client, messages, List.of(), "auto", isDeepSeekFlash(), unavailableMessage);
            String content = message.path("content").textValue();
            if (content == null || content.strip().isEmpty() || content.length() > 20_000) {
                throw unavailable(unavailableMessage);
            }
            return content.strip();
        } catch (RestClientException exception) {
            throw unavailable(unavailableMessage);
        }
    }

    ToolLoopResult chatWithTools(String system, List<Map<String, Object>> historyMessages, String userMessage,
            List<ToolSpec> tools, ToolExecutor executor, int maxRounds, String unavailableMessage) {
        return chatWithTools(system, historyMessages, userMessage, tools, executor, maxRounds, false,
                unavailableMessage);
    }

    ToolLoopResult chatWithTools(String system, List<Map<String, Object>> historyMessages, String userMessage,
            List<ToolSpec> tools, ToolExecutor executor, int maxRounds, boolean requireToolFirst,
            String unavailableMessage) {
        requireConfigured(unavailableMessage);
        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", system));
        if (historyMessages != null) {
            for (Map<String, Object> turn : historyMessages) {
                Object role = turn.get("role");
                Object content = turn.get("content");
                if (role != null && content != null) {
                    messages.add(Map.of("role", role.toString(), "content", content.toString()));
                }
            }
        }
        messages.add(Map.of("role", "user", "content", userMessage));

        List<Map<String, Object>> toolDefs = tools == null ? List.of() : tools.stream()
                .map(tool -> Map.<String, Object>of(
                        "type", "function",
                        "function", Map.of(
                                "name", tool.name(),
                                "description", tool.description(),
                                "parameters", tool.parameters())))
                .toList();

        List<String> toolsUsed = new ArrayList<>();
        int rounds = Math.max(1, maxRounds);
        try {
            for (int round = 0; round < rounds; round++) {
                String toolChoice = (round == 0 && requireToolFirst && !toolDefs.isEmpty()) ? "required" : "auto";
                JsonNode message = invoke(client, messages, toolDefs, toolChoice, isDeepSeekFlash(),
                        unavailableMessage);
                JsonNode toolCalls = message.path("tool_calls");
                if (toolCalls.isArray() && !toolCalls.isEmpty()) {
                    Map<String, Object> assistantMsg = new LinkedHashMap<>();
                    assistantMsg.put("role", "assistant");
                    String assistantContent = message.path("content").isTextual()
                            ? message.path("content").textValue() : "";
                    assistantMsg.put("content", assistantContent);
                    assistantMsg.put("tool_calls", json.convertValue(toolCalls, List.class));
                    messages.add(assistantMsg);

                    int count = Math.min(toolCalls.size(), MAX_TOOL_CALLS_PER_ROUND);
                    for (int i = 0; i < count; i++) {
                        JsonNode call = toolCalls.get(i);
                        String callId = call.path("id").asText("call_" + round + "_" + i);
                        String name = call.path("function").path("name").asText("");
                        JsonNode args = parseToolArguments(call.path("function").path("arguments"));
                        toolsUsed.add(name);
                        String result;
                        try {
                            result = executor.execute(name, args);
                        } catch (ApiException exception) {
                            if (exception.status() == 503) throw exception;
                            result = errorJson(exception.getMessage());
                        } catch (IllegalArgumentException exception) {
                            result = errorJson(exception.getMessage());
                        }
                        messages.add(Map.of("role", "tool", "tool_call_id", callId,
                                "content", result == null ? "{}" : result));
                    }
                    continue;
                }
                String content = message.path("content").textValue();
                if (content == null || content.strip().isEmpty() || content.length() > 20_000) {
                    throw unavailable(unavailableMessage);
                }
                return new ToolLoopResult(content.strip(), List.copyOf(toolsUsed));
            }
            // Final turn without tools to force a synthesized reply.
            JsonNode finalMessage = invoke(client, messages, List.of(), "auto", isDeepSeekFlash(), unavailableMessage);
            String finalContent = finalMessage.path("content").textValue();
            if (finalContent == null || finalContent.strip().isEmpty() || finalContent.length() > 20_000) {
                throw unavailable(unavailableMessage);
            }
            return new ToolLoopResult(finalContent.strip(), List.copyOf(toolsUsed));
        } catch (RestClientException exception) {
            throw unavailable(unavailableMessage);
        }
    }

    private JsonNode complete(RestClient target, String system, Object input, String unavailableMessage,
            boolean disableThinkingForFlash) {
        requireConfigured(unavailableMessage);
        try {
            var messages = List.<Map<String, Object>>of(
                    Map.of("role", "system", "content", system),
                    Map.of("role", "user", "content", json.writeValueAsString(input)));
            JsonNode message = invoke(target, messages, List.of(), "auto",
                    disableThinkingForFlash && isDeepSeekFlash(), unavailableMessage);
            String content = message.path("content").textValue();
            if (content == null || content.length() > 20_000) throw unavailable(unavailableMessage);
            var output = json.readTree(stripJsonFence(content));
            if (output == null || !output.isObject()) throw unavailable(unavailableMessage);
            return output;
        } catch (RestClientException | JsonProcessingException exception) {
            throw unavailable(unavailableMessage);
        }
    }

    private JsonNode invoke(RestClient target, List<Map<String, Object>> messages,
            List<Map<String, Object>> tools, String toolChoice, boolean disableThinking, String unavailableMessage) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("stream", false);
        if (!tools.isEmpty()) {
            body.put("tools", tools);
            body.put("tool_choice", toolChoice == null || toolChoice.isBlank() ? "auto" : toolChoice);
        }
        if (disableThinking) {
            body.put("thinking", Map.of("type", "disabled"));
        }
        JsonNode envelope = target.post().uri(endpoint).headers(headers -> headers.setBearerAuth(key))
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve().body(JsonNode.class);
        JsonNode message = envelope == null ? null : envelope.path("choices").path(0).path("message");
        if (message == null || message.isMissingNode() || !message.isObject()) {
            throw unavailable(unavailableMessage);
        }
        return message;
    }

    private JsonNode parseToolArguments(JsonNode raw) {
        if (raw == null || raw.isMissingNode() || raw.isNull()) return json.createObjectNode();
        if (raw.isObject()) return raw;
        if (!raw.isTextual()) return json.createObjectNode();
        String text = raw.textValue().strip();
        if (text.isEmpty()) return json.createObjectNode();
        try {
            JsonNode parsed = json.readTree(stripJsonFence(text));
            return parsed != null && parsed.isObject() ? parsed : json.createObjectNode();
        } catch (JsonProcessingException ignored) {
            return json.createObjectNode();
        }
    }

    private String errorJson(String message) {
        try {
            return json.writeValueAsString(Map.of("error", message == null ? "参数无效" : message));
        } catch (JsonProcessingException ignored) {
            return "{\"error\":\"参数无效\"}";
        }
    }

    private boolean isDeepSeekFlash() {
        return model.toLowerCase(Locale.ROOT).startsWith("deepseek-flash");
    }

    static String sanitizePlainReply(String raw) {
        if (raw == null) return "";
        String text = raw.replace("\r\n", "\n");
        text = SOURCE_TAG.matcher(text).replaceAll("");
        text = MD_HEADING.matcher(text).replaceAll("");
        text = MD_BOLD_STAR.matcher(text).replaceAll("$1");
        text = MD_BOLD_UNDER.matcher(text).replaceAll("$1");
        text = MD_INLINE_CODE.matcher(text).replaceAll("$1");

        String[] lines = text.split("\n", -1);
        List<String> out = new ArrayList<>(lines.length);
        for (String line : lines) {
            if (MD_TABLE_SEP.matcher(line).matches()) {
                continue;
            }
            var rowMatcher = MD_TABLE_ROW.matcher(line);
            if (rowMatcher.matches()) {
                String[] cells = rowMatcher.group(1).split("\\|", -1);
                List<String> cleaned = new ArrayList<>(cells.length);
                for (String cell : cells) {
                    String trimmed = cell.strip();
                    if (!trimmed.isEmpty()) cleaned.add(trimmed);
                }
                if (!cleaned.isEmpty()) {
                    out.add("· " + String.join(" · ", cleaned));
                }
                continue;
            }
            out.add(line);
        }
        String joined = String.join("\n", out);
        return EXCESS_NEWLINES.matcher(joined).replaceAll("\n\n").strip();
    }

    static String stripJsonFence(String raw) {
        if (raw == null) return "";
        String text = raw.strip();
        if (text.startsWith("```")) {
            int firstNewline = text.indexOf('\n');
            if (firstNewline > 0) {
                text = text.substring(firstNewline + 1);
            } else {
                text = text.substring(3);
            }
            int closing = text.lastIndexOf("```");
            if (closing >= 0) {
                text = text.substring(0, closing);
            }
            text = text.strip();
        }
        return text;
    }

    static ApiException unavailable(String message) {
        return new ApiException(503, 50301, message);
    }

    private static URI completionEndpoint(String baseUrl) {
        if (baseUrl.isBlank()) return null;
        try {
            var uri = URI.create(baseUrl.strip().replaceAll("/+$", "") + "/chat/completions");
            if (uri.getHost() != null && uri.getRawQuery() == null && uri.getRawFragment() == null
                    && uri.getUserInfo() == null && ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme()))) {
                return uri;
            }
        } catch (IllegalArgumentException ignored) {
            // Configuration errors are returned as an unavailable assistant.
        }
        return null;
    }

    public record ToolSpec(String name, String description, Map<String, Object> parameters) {}

    @FunctionalInterface
    public interface ToolExecutor {
        String execute(String name, JsonNode arguments);
    }

    public record ToolLoopResult(String content, List<String> toolsUsed) {}
}
