package com.momentsync.chat;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Import;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"moment.auth.secret=test-only-fixed-secret-for-chat-cards", "moment.auth.issuer=moment-chat-cards-test"})
@AutoConfigureMockMvc
@Import(ChatPostCardIntegrationTest.CardConfiguration.class)
class ChatPostCardIntegrationTest extends ChatIntegrationFixture {
    @Autowired TestCards cards;

    @Test
    void sendingChecksSenderButStoresOnlyReferenceAndRendersEachRecipientIndependently() throws Exception {
        cards.reset();
        cards.allowed.put(2001L, Set.of(1L));
        long group = group(2002L, 2003L);
        var response = data(postAs(2001, path(group) + "/messages",
                "{\"messageType\":\"POST_CARD\",\"refPostId\":\"1\",\"content\":\"client forged snapshot\",\"postCard\":{\"title\":\"forged\"}}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.postCard.title").value("test-only safe title 1")));
        long message = response.path("id").asLong();
        assertThat(jdbc.queryForObject("SELECT content FROM chat_message WHERE id=?", String.class, message)).isEmpty();
        assertThat(jdbc.queryForObject("SELECT ref_post_id FROM chat_message WHERE id=?", Long.class, message)).isEqualTo(1);
        var recipient = messages.delivery(2002, group, message).orElseThrow();
        assertThat(recipient.cardAvailable()).isFalse();
        assertThat(recipient.postCard()).isNull();
        assertThat(recipient.content()).isEqualTo("帖子暂不可用");
        assertThat(conversations.get(2002, group).lastMessage().postCard()).isNull();
        cards.allowed.put(2002L, Set.of(1L));
        assertThat(messages.history(2002, group, null, 20).items().get(0).postCard().title()).isEqualTo("test-only safe title 1");
        cards.allowed.put(2001L, Set.of());
        assertThat(messages.history(2001, group, null, 20).items().get(0).postCard()).isNull();
        assertThat(conversations.get(2001, group).lastMessage().content()).isEqualTo("帖子暂不可用");
        assertThat(messages.delivery(2001, group, message).orElseThrow().postCard()).isNull();
        assertThatThrownBy(() -> messages.send(2001, group, new SendChatMessage("POST_CARD", "forged", 1L))).isInstanceOf(ApiException.class);
        assertThat(messages.history(2003, group, null, 20).items().get(0).postCard()).isNull();
    }

    @Test
    void historyAndConversationListResolveCardsInOneBatchPerViewer() {
        cards.reset();
        cards.allowed.put(2001L, Set.of(1L, 2L));
        cards.allowed.put(2002L, Set.of(2L));
        long direct = direct();
        messages.send(2001, direct, new SendChatMessage("POST_CARD", null, 1L));
        messages.send(2001, direct, new SendChatMessage("POST_CARD", null, 2L));
        cards.calls.clear();
        var history = messages.history(2002, direct, null, 20);
        assertThat(cards.calls).containsExactly(new Resolution(2002, Set.of(1L, 2L)));
        assertThat(history.items()).extracting(ChatMessage::cardAvailable).containsExactly(true, false);
        long group = group(2002L);
        messages.send(2001, group, new SendChatMessage("POST_CARD", null, 1L));
        cards.calls.clear();
        conversations.list(2002, new com.momentsync.web.PageRequest(1, 20));
        assertThat(cards.calls).containsExactly(new Resolution(2002, Set.of(1L, 2L)));
        members.kick(2001, group, 2002);
        assertThat(messages.delivery(2002, group, Long.parseLong(messages.history(2001, group, null, 20).items().get(0).id()))).isEmpty();
    }

    record Resolution(long viewer, Set<Long> ids) {}

    /** Test stand-in only: permission sets are explicitly supplied by tests, not a production visibility policy. */
    static class TestCards implements ChatPostCards {
        final Map<Long, Set<Long>> allowed = new ConcurrentHashMap<>();
        final List<Resolution> calls = new CopyOnWriteArrayList<>();
        void reset() { allowed.clear(); calls.clear(); }
        @Override
        public Map<Long, PostCardPreview> resolve(long viewer, Collection<Long> postIds) {
            calls.add(new Resolution(viewer, Set.copyOf(postIds)));
            return postIds.stream().filter(id -> allowed.getOrDefault(viewer, Set.of()).contains(id)).collect(Collectors.toMap(id -> id,
                    id -> new PostCardPreview(Long.toString(id), "test-only safe title " + id,
                            null, new AuthorResponse("2001", "test author", null))));
        }
    }

    @TestConfiguration
    static class CardConfiguration {
        @Bean @Primary TestCards testOnlyChatPostCards() { return new TestCards(); }
    }
}
