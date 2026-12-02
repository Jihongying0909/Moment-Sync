package com.momentsync.chat;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import com.momentsync.web.ApiException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

@Component
class ChatRendering {
    private final ObjectProvider<ChatPostCards> postCards;

    ChatRendering(ObjectProvider<ChatPostCards> postCards) {
        this.postCards = postCards;
    }

    void requireShareable(long sender, long postId) {
        ChatInput.positive(postId);
        ChatPostCards resolver = postCards.getIfAvailable();
        if (resolver == null) throw new ApiException(503, 50301, "帖子卡片暂不可用，请稍后再试");
        if (!resolver.resolve(sender, List.of(postId)).containsKey(postId)) throw ChatAccess.forbidden();
    }

    List<ChatMessage> render(long viewer, Collection<ChatRepository.StoredMessage> messages) {
        List<Long> ids = messages.stream().filter(message -> "POST_CARD".equals(message.type()))
                .map(ChatRepository.StoredMessage::postId).filter(java.util.Objects::nonNull).distinct().toList();
        ChatPostCards resolver = postCards.getIfAvailable();
        Map<Long, PostCardPreview> cards = resolver == null || ids.isEmpty() ? Map.of() : resolver.resolve(viewer, ids);
        return messages.stream().map(message -> {
            boolean card = "POST_CARD".equals(message.type());
            PostCardPreview preview = card && message.postId() != null ? cards.get(message.postId()) : null;
            return new ChatMessage(Long.toString(message.id()), Long.toString(message.conversationId()), Long.toString(message.sender()),
                    message.type(), card ? (preview == null ? "帖子暂不可用" : "") : message.content(),
                    message.postId() == null ? null : Long.toString(message.postId()), preview, card && preview != null, message.createdAt());
        }).toList();
    }
}
