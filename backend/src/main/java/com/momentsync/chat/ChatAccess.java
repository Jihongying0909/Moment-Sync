package com.momentsync.chat;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import com.momentsync.auth.ActiveAccounts;
import com.momentsync.user.UserLocks;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.ApiException;
import org.springframework.stereotype.Component;

/** Shared authorization and lock order for all chat transports. Call mutation only inside a transaction. */
@Component
class ChatAccess {
    private final ChatRepository repository;
    private final ActiveAccounts accounts;
    private final UserLocks users;
    private final UserRelationshipService relationships;

    ChatAccess(ChatRepository repository, ActiveAccounts accounts, UserLocks users, UserRelationshipService relationships) {
        this.repository = repository;
        this.accounts = accounts;
        this.users = users;
        this.relationships = relationships;
    }

    ChatRepository.Conversation conversation(long id) {
        ChatInput.positive(id);
        return repository.conversation(id, false).orElseThrow(ChatAccess::missing);
    }

    ChatRepository.Membership member(long viewer, long conversation) {
        ChatInput.positive(viewer, conversation);
        accounts.requireActive(viewer);
        conversation(conversation);
        return repository.membership(conversation, viewer).orElseThrow(ChatAccess::forbidden);
    }

    ChatRepository.Conversation mutation(long viewer, long id, Collection<Long> extraUsers) {
        ChatInput.positive(viewer, id);
        var metadata = conversation(id);
        List<Long> locked = new ArrayList<>(extraUsers);
        locked.add(viewer);
        if ("DIRECT".equals(metadata.type())) {
            // The immutable canonical key is independent of mutable membership rows.
            for (String user : metadata.directKey().split(":")) locked.add(Long.parseLong(user));
        }
        users.lockUsers(locked.stream().distinct().toList());
        accounts.requireActiveLocked(viewer);
        var conversation = repository.conversation(id, true).orElseThrow(ChatAccess::missing);
        if (repository.membership(id, viewer, true).isEmpty()) throw forbidden();
        return conversation;
    }

    void requireFriend(long viewer, long peer) {
        if (!relationships.isFriend(viewer, peer)) throw new ApiException(403, 40301, "仅可与当前好友聊天或邀请当前好友");
    }

    void requireFriendLocked(long viewer, long peer) {
        if (!relationships.friendsLocked(viewer, List.of(peer)).contains(peer)) throw forbidden();
    }

    void requireDirectPeerActiveLocked(long peer) {
        if (!repository.active(peer)) throw missing();
    }

    void requireWritableLocked(long viewer, ChatRepository.Conversation conversation) {
        if ("DIRECT".equals(conversation.type())) {
            for (String id : conversation.directKey().split(":")) {
                long peer = Long.parseLong(id);
                if (peer != viewer) {
                    if (!repository.active(peer)) throw forbidden();
                    if (!relationships.friendsLocked(viewer, List.of(peer)).contains(peer)) {
                        if (repository.sentCountLocked(conversation.id(), viewer) >= 1) {
                            throw new ApiException(403, 40301, "未添加好友最多可向对方发送 1 条私信，添加好友后即可畅聊");
                        }
                    }
                }
            }
        }
    }

    void requireDeliverable(long recipient, ChatRepository.Conversation conversation) {
        if ("DIRECT".equals(conversation.type())) {
            for (String id : conversation.directKey().split(":")) {
                long peer = Long.parseLong(id);
                if (peer != recipient && !repository.active(peer)) throw forbidden();
            }
        }
    }

    static void group(ChatRepository.Conversation conversation) {
        if (!"GROUP".equals(conversation.type())) throw ApiException.invalid("该操作仅适用于群聊");
    }

    static void owner(long viewer, ChatRepository.Conversation conversation) {
        if (!Long.valueOf(viewer).equals(conversation.owner())) throw forbidden();
    }

    static ApiException missing() { return new ApiException(404, 40401, "会话或消息不存在"); }
    static ApiException forbidden() { return new ApiException(403, 40301, "无权访问该会话或执行该操作"); }
}
