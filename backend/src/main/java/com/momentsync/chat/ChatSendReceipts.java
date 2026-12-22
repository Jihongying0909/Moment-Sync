package com.momentsync.chat;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import com.momentsync.web.ApiException;
import org.springframework.stereotype.Component;

/**
 * Single-instance retry window. Keep IDs only, never cached payloads or rendered previews.
 * Call under the conversation write lock so a concurrent retry waits for commit or rollback.
 */
@Component
final class ChatSendReceipts {
    private static final int CAPACITY = 8192;
    private final Map<Key, Long> recent = new LinkedHashMap<>();
    private final ChatRepository repository;
    private final ChatSceneryPostcards postcards;

    ChatSendReceipts(ChatRepository repository, ChatSceneryPostcards postcards) {
        this.postcards = postcards;
        this.repository = repository;
    }

    Optional<ChatRepository.StoredMessage> previous(long sender, long conversation, SendChatMessage command,
            String content) {
        if (command.retryKey() == null) return Optional.empty();
        Long id;
        synchronized (recent) {
            id = recent.get(new Key(sender, conversation, command.retryKey()));
        }
        if (id == null) return Optional.empty();

        // A current read also handles a rollback after remember(): no row means no receipt.
        var previous = repository.message(conversation, id, 0, true);
        if (previous.isEmpty()) return Optional.empty();
        var message = previous.orElseThrow();
        var member = repository.membership(conversation, sender, true).orElseThrow(ChatAccess::forbidden);
        if (id <= member.floor() || message.sender() != sender || !message.type().equals(command.messageType())
                || !Objects.equals(message.postId(), command.refPostId()) || !matchesContent(message, content)) {
            throw new ApiException(409, 40901, "消息标识已使用，请核对聊天记录");
        }
        return previous;
    }

    private boolean matchesContent(ChatRepository.StoredMessage message, String content) {
        // The same postcard can have a different server snapshot after midnight or a spot edit.
        if ("POSTCARD".equals(message.type())) {
            return postcards.postcardId(message.content()) == postcards.postcardId(content);
        }
        return message.content().equals(content);
    }

    void remember(long sender, long conversation, String retryKey, long messageId) {
        if (retryKey == null) return;
        synchronized (recent) {
            recent.put(new Key(sender, conversation, retryKey), messageId);
            if (recent.size() > CAPACITY) recent.remove(recent.keySet().iterator().next());
        }
    }

    private record Key(long sender, long conversation, String retryKey) {}
}
