package com.momentsync.chat;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import com.momentsync.web.AuthorResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Import;
import static org.assertj.core.api.Assertions.assertThat;

@Import(ChatWebSocketPostCardIntegrationTest.CardConfiguration.class)
class ChatWebSocketPostCardIntegrationTest extends ChatSocketIntegrationFixture {
    @Autowired TestCards cards;

    @Test
    void socketMessageResolvesEachViewerAfterCommitInsteadOfBroadcastingSenderPreview() throws Exception {
        cards.allowed.put(3001L, Set.of(1L));
        cards.allowed.put(3003L, Set.of(1L));
        long group = Long.parseLong(conversations.createGroup(3001, "ws-card-test", List.of(3002L, 3003L)).id());
        try (Client sender = auth(3001); Client denied = auth(3002); Client allowed = auth(3003)) {
            drainWorkers();
            withBlockedPushes(() -> {
                try {
                    sender.send(Map.of("type", "SEND", "conversationId", Long.toString(group), "messageType", "POST_CARD", "refPostId", "1"));
                    assertThat(sender.await("ACK").path("data").path("postCard").path("title").asText()).isEqualTo("test-only card");
                    // Permission changes after the send response must apply to queued delivery too.
                    cards.allowed.put(3001L, Set.of());
                } catch (Exception exception) {
                    throw new AssertionError(exception);
                }
            });
            for (Client viewer : List.of(sender, denied)) {
                var message = viewer.await("MESSAGE").path("data");
                assertThat(message.path("postCard").isNull()).isTrue();
                assertThat(message.path("cardAvailable").asBoolean()).isFalse();
                assertThat(message.path("content").asText()).isEqualTo("帖子暂不可用");
            }
            assertThat(allowed.await("MESSAGE").path("data").path("postCard").path("title").asText()).isEqualTo("test-only card");
        } finally { cards.allowed.clear(); }
    }

    /** Explicit permissions for deterministic per-recipient socket tests. */
    static final class TestCards implements ChatPostCards {
        final Map<Long, Set<Long>> allowed = new ConcurrentHashMap<>();
        @Override
        public Map<Long, PostCardPreview> resolve(long viewer, Collection<Long> postIds) {
            return postIds.stream().filter(id -> allowed.getOrDefault(viewer, Set.of()).contains(id))
                    .collect(Collectors.toMap(id -> id, id -> new PostCardPreview(Long.toString(id), "test-only card", null,
                            new AuthorResponse("3001", "test author", null))));
        }
    }

    @TestConfiguration
    static class CardConfiguration {
        @Bean @Primary TestCards testOnlySocketCards() { return new TestCards(); }
    }
}
