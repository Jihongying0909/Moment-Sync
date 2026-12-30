package com.momentsync.chat;

import java.util.List;
import java.util.Optional;
import com.momentsync.media.PublicImages;
import com.momentsync.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

/** Shared message rules for HTTP, WebSocket commands, and trusted server-side callers. */
@Service
@Transactional(readOnly = true)
public class ChatMessages {
    private static final String IMAGE_PATH = "/api/files/images/";
    private final ChatRepository repository;
    private final ChatAccess access;
    private final ChatSendReceipts receipts;
    private final ChatRendering rendering;
    private final ChatSceneryPostcards postcards;
    private final PublicImages images;
    private final String imageBase;
    private final ApplicationEventPublisher events;

    public ChatMessages(ChatRepository repository, ChatAccess access, ChatRendering rendering,
            ChatSceneryPostcards postcards, PublicImages images, ChatSendReceipts receipts,
            @Value("${moment.media.public-base-url:http://localhost:8080}") String imageBase, ApplicationEventPublisher events) {
        this.repository = repository;
        this.access = access;
        this.receipts = receipts;
        this.rendering = rendering;
        this.postcards = postcards;
        this.images = images;
        this.imageBase = imageBase.replaceAll("/+$", "");
        this.events = events;
    }

    @Transactional
    public ChatMessage send(long sender, long conversationId, SendChatMessage command) {
        if (command == null || command.messageType() == null) throw ApiException.invalid("缺少消息类型");
        var conversation = access.mutation(sender, conversationId, List.of());
        String content = validateContent(sender, command);
        var previous = receipts.previous(sender, conversationId, command, content);
        if (previous.isPresent()) {
            return rendering.render(sender, List.of(previous.get())).get(0);
        }
        access.requireWritableLocked(sender, conversation);
        var message = persist(sender, conversationId, command, content);
        return rendering.render(sender, List.of(message)).get(0);
    }

    private ChatRepository.StoredMessage persist(long sender, long conversationId, SendChatMessage command,
            String content) {
        long messageId = repository.insertMessage(conversationId, sender, command.messageType(), content, command.refPostId());
        var message = repository.message(conversationId, messageId, 0).orElseThrow(ChatAccess::missing);
        receipts.remember(sender, conversationId, command.retryKey(), messageId);
        events.publishEvent(new ChatMessageCommitted(conversationId, messageId));
        events.publishEvent(new ChatConversationsChanged(repository.memberIds(conversationId, true)));
        return message;
    }

    public ChatHistory history(long viewer, long conversationId, Long beforeId, int pageSize) {
        if (pageSize < 1 || pageSize > 50) throw ApiException.invalid("pageSize 须为 1–50");
        if (beforeId != null) ChatInput.positive(beforeId);
        var member = access.member(viewer, conversationId);
        var messages = repository.history(conversationId, member.floor(), beforeId == null ? Long.MAX_VALUE : beforeId, pageSize + 1);
        boolean hasMore = messages.size() > pageSize;
        var page = messages.subList(0, Math.min(messages.size(), pageSize));
        return new ChatHistory(rendering.render(viewer, page), hasMore,
                hasMore ? Long.toString(page.get(page.size() - 1).id()) : null);
    }

    public ChatHistory archive(long viewer, long conversationId, Long before, java.time.LocalDate date, boolean images) {
        if (date == null && !images) throw ApiException.invalid("请选择日期或相册");
        if (date != null && (date.getYear()<1000 || date.getYear()>9998)) throw ApiException.invalid("日期超出范围");
        var member = access.member(viewer, conversationId);
        var rows = repository.archive(conversationId, member.floor(), before == null ? Long.MAX_VALUE : before, date, images);
        boolean more = rows.size()>30;
        var page = rows.subList(0, Math.min(30, rows.size()));
        return new ChatHistory(rendering.render(viewer, page), more, more ? Long.toString(page.get(29).id()) : null);
    }

    @Transactional
    public ChatRead markRead(long viewer, long conversationId, long lastReadMessageId) {
        ChatInput.positive(lastReadMessageId);
        access.mutation(viewer, conversationId, List.of());
        var member = repository.membership(conversationId, viewer, true).orElseThrow(ChatAccess::forbidden);
        repository.message(conversationId, lastReadMessageId, member.floor(), true).orElseThrow(ChatAccess::missing);
        repository.markRead(conversationId, viewer, lastReadMessageId);
        var updated = repository.membership(conversationId, viewer, true).orElseThrow(ChatAccess::forbidden);
        events.publishEvent(new ChatReadCommitted(viewer));
        return new ChatRead(Long.toString(updated.readId()), repository.unreadLocked(conversationId, viewer, updated));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public long unreadCount(long viewer) {
        ChatInput.positive(viewer);
        if (!repository.active(viewer)) throw new ApiException(401, 40101, "登录已失效，请重新登录");
        return repository.unreadCount(viewer);
    }

    /** Trusted event consumer enumeration only. Call delivery for each recipient immediately before sending. */
    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public List<Long> deliveryRecipients(long conversationId) {
        ChatInput.positive(conversationId);
        return repository.memberIds(conversationId);
    }

    /** Rechecks account, membership period, and direct friendship; never fan out the sender's response. */
    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public Optional<ChatMessage> delivery(long recipient, long conversationId, long messageId) {
        ChatInput.positive(recipient, conversationId, messageId);
        if (!repository.active(recipient)) return Optional.empty();
        var conversation = repository.conversation(conversationId, false);
        var member = repository.membership(conversationId, recipient);
        if (conversation.isEmpty() || member.isEmpty()) return Optional.empty();
        try {
            access.requireDeliverable(recipient, conversation.orElseThrow());
        } catch (ApiException denied) {
            if (denied.status() == 403) return Optional.empty();
            throw denied;
        }
        return repository.message(conversationId, messageId, member.orElseThrow().floor())
                .map(message -> rendering.render(recipient, List.of(message)).get(0));
    }

    private String validateContent(long sender, SendChatMessage command) {
        String type = command.messageType();
        String content = command.content();
        if (!"POST_CARD".equals(type) && command.refPostId() != null) throw ApiException.invalid("仅 POST_CARD 可引用帖子");
        return switch (type) {
            case "TEXT" -> {
                if (content == null || content.isBlank() || content.codePointCount(0, content.length()) > 2000) {
                    throw ApiException.invalid("文字消息须为 1–2000 个字符");
                }
                yield content;
            }
            case "IMAGE" -> imageReference(content);
            case "POSTCARD" -> postcards.snapshot(sender, content);
            case "POST_CARD" -> {
                if (command.refPostId() == null) throw ApiException.invalid("POST_CARD 必须提供 refPostId");
                rendering.requireShareable(sender, command.refPostId());
                yield "";
            }
            default -> throw ApiException.invalid("messageType 必须为 TEXT、IMAGE、POST_CARD 或 POSTCARD");
        };
    }

    private String imageReference(String content) {
        if (content == null || content.length() > 500) throw ApiException.invalid("图片地址无效");
        String prefix;
        if (content.startsWith(IMAGE_PATH)) prefix = IMAGE_PATH;
        else if (content.startsWith(imageBase + IMAGE_PATH)) prefix = imageBase + IMAGE_PATH;
        else throw ApiException.invalid("仅可发送本站已上传的图片");
        String name = content.substring(prefix.length());
        images.requireReadable(name);
        return imageBase + IMAGE_PATH + name;
    }
}
