package com.momentsync.chat;

import java.util.List;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.ApiException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ChatMembers {
    private final ChatRepository repository;
    private final ChatAccess access;
    private final UserRelationshipService relationships;
    private final ApplicationEventPublisher events;

    public ChatMembers(ChatRepository repository, ChatAccess access, UserRelationshipService relationships, ApplicationEventPublisher events) {
        this.repository = repository;
        this.access = access;
        this.relationships = relationships;
        this.events = events;
    }

    public List<ChatMember> list(long viewer, long conversationId) {
        access.member(viewer, conversationId);
        return repository.roster(conversationId);
    }

    @Transactional
    public void rename(long viewer, long conversationId, String name) {
        String groupName = ChatInput.name(name);
        var conversation = access.mutation(viewer, conversationId, List.of());
        ChatAccess.group(conversation);
        ChatAccess.owner(viewer, conversation);
        repository.rename(conversationId, groupName);
        changed(repository.memberIds(conversationId, true));
    }

    @Transactional
    public void invite(long viewer, long conversationId, List<Long> userIds) {
        List<Long> invited = ChatInput.members(viewer, userIds);
        var conversation = access.mutation(viewer, conversationId, invited);
        ChatAccess.group(conversation);
        List<Long> current = repository.memberIds(conversationId, true);
        List<Long> additions = invited.stream().filter(id -> !current.contains(id)).toList();
        if (current.size() + additions.size() > 50) throw ApiException.invalid("群聊最多 50 人");
        var friends = relationships.friendsLocked(viewer, additions);
        for (long id : additions) if (!friends.contains(id)) throw ChatAccess.forbidden();
        if (additions.isEmpty()) return;
        long floor = repository.maxMessageLocked(conversationId);
        for (long id : additions) repository.addMember(conversationId, id, "MEMBER", floor);
        changed(repository.memberIds(conversationId, true));
    }

    @Transactional
    public void leave(long viewer, long conversationId) {
        // Prelock every observed successor before the conversation: owner_id's FK also locks its user row.
        // Gather for every leaver, because ownership may transfer to them while they wait for these locks.
        List<Long> candidates = repository.memberIds(conversationId);
        var conversation = access.mutation(viewer, conversationId, candidates);
        ChatAccess.group(conversation);
        List<Long> previous = repository.memberIds(conversationId, true);
        Long next = previous.stream().filter(id -> id != viewer).findFirst().orElse(null);
        boolean leavingOwner = Long.valueOf(viewer).equals(conversation.owner());
        if (leavingOwner && next != null && !candidates.contains(next)) {
            throw new ApiException(409, 40901, "群成员已变化，请重试退群");
        }
        repository.removeMember(conversationId, viewer);
        if (leavingOwner) repository.transferOwner(conversationId, next);
        changed(previous);
    }

    @Transactional
    public void kick(long viewer, long conversationId, long target) {
        ChatInput.positive(target);
        if (viewer == target) throw ApiException.invalid("请使用退出群聊接口");
        var conversation = access.mutation(viewer, conversationId, List.of(target));
        ChatAccess.group(conversation);
        ChatAccess.owner(viewer, conversation);
        if (repository.membership(conversationId, target, true).isEmpty()) throw ChatAccess.missing();
        List<Long> previous = repository.memberIds(conversationId, true);
        repository.removeMember(conversationId, target);
        changed(previous);
    }

    private void changed(List<Long> users) {
        events.publishEvent(new ChatConversationsChanged(users));
    }
}
