package com.momentsync.agent;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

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
    private final RestClient client;
    private final RestClient fastClient;
    private final URI endpoint;
    private final String key;
    private final String model;
    private final ObjectMapper json;

    ModelClient(RestClient.Builder builder, ObjectMapper json,
            @Value("${LLM_BASE_URL:}") String baseUrl, @Value("${LLM_API_KEY:}") String key,
            @Value("${LLM_MODEL:}") String model) {
        var requestFactory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build());
        requestFactory.setReadTimeout(Duration.ofSeconds(20));
        client = builder.clone().requestFactory(requestFactory).build();

        var fastFactory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build());
        fastFactory.setReadTimeout(Duration.ofSeconds(5));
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
        return complete(client, system, input, unavailableMessage);
    }

    JsonNode completeFast(String system, Object input, String unavailableMessage) {
        return complete(fastClient, system, input, unavailableMessage);
    }

    private JsonNode complete(RestClient target, String system, Object input, String unavailableMessage) {
        requireConfigured(unavailableMessage);
        try {
            var messages = List.of(new Message("system", system),
                    new Message("user", json.writeValueAsString(input)));
            JsonNode envelope = target.post().uri(endpoint).headers(headers -> headers.setBearerAuth(key))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("model", model, "messages", messages, "stream", false))
                    .retrieve().body(JsonNode.class);
            String content = envelope == null ? null : envelope.path("choices").path(0)
                    .path("message").path("content").textValue();
            if (content == null || content.length() > 20_000) throw unavailable(unavailableMessage);
            var output = json.readTree(content);
            if (output == null || !output.isObject()) throw unavailable(unavailableMessage);
            return output;
        } catch (RestClientException | JsonProcessingException exception) {
            throw unavailable(unavailableMessage);
        }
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

    private record Message(String role, String content) {}
}
