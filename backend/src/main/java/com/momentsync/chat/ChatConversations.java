package com.momentsync.chat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import com.momentsync.auth.ActiveAccounts;
import com.momentsync.user.UserLocks;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Entry points for HTTP, WebSocket list refreshes, and buddy flows. All IDs are verified account IDs. */
@Service
@Transactional(readOnly = true)
public class ChatConversations {
    private final ChatRepository repository;
    private final ChatAccess access;
    private final ActiveAccounts accounts;
    private final UserLocks locks;
    private final UserRelationshipService relationships;
    private final ChatRendering rendering;
    private final ApplicationEventPublisher events;

    public ChatConversations(ChatRepository repository, ChatAccess access, ActiveAccounts accounts, UserLocks locks,
            UserRelationshipService relationships, ChatRendering rendering, ApplicationEventPublisher events) {
        this.repository = repository;
        this.access = access;
        this.accounts = accounts;
        this.locks = locks;
        this.relationships = relationships;
        this.rendering = rendering;
        this.events = events;
    }

    @Transactional
    public ChatConversation openDirect(long viewer, long peer) {
        ChatInput.positive(viewer, peer);
        if (viewer == peer) throw com.momentsync.web.ApiException.invalid("不能与自己创建私聊");
        locks.lockPair(viewer, peer);
        accounts.requireActiveLocked(viewer);
        access.requireDirectPeerActiveLocked(peer);
        String key = Math.min(viewer, peer) + ":" + Math.max(viewer, peer);
        boolean created = repository.insertDirectIfAbsent(key);
        long id = repository.direct(key).orElseThrow(ChatAccess::missing).id();
        if (created) {
            repository.addMember(id, viewer, "MEMBER", 0);
            repository.addMember(id, peer, "MEMBER", 0);
            events.publishEvent(new ChatConversationsChanged(List.of(viewer, peer)));
        }
        return render(viewer, repository.list(viewer, new PageRequest(1, 1), id, true), true).get(0);
    }

    @Transactional
    public ChatConversation createGroup(long viewer, String name, List<Long> memberIds) {
        ChatInput.positive(viewer);
        String groupName = ChatInput.name(name);
        List<Long> members = ChatInput.members(viewer, memberIds);
        List<Long> all = new ArrayList<>(members);
        all.add(viewer);
        locks.lockUsers(all);
        accounts.requireActiveLocked(viewer);
        var friends = relationships.friendsLocked(viewer, members);
        for (long member : members) if (!friends.contains(member)) throw ChatAccess.forbidden();
        long id = repository.create("GROUP", null, groupName, viewer);
        repository.addMember(id, viewer, "OWNER", 0);
        for (long member : members) repository.addMember(id, member, "MEMBER", 0);
        events.publishEvent(new ChatConversationsChanged(all));
        return render(viewer, repository.list(viewer, new PageRequest(1, 1), id, true), true).get(0);
    }

    @Transactional
    public String ensureBuddyGroup(long owner, String name, List<Long> participantIds) {
        ChatInput.positive(owner);
        String groupName = ChatInput.name(name);
        List<Long> cleanMembers = participantIds == null ? List.of()
                : participantIds.stream().filter(id -> id != null && id > 0 && id != owner).distinct().limit(49).toList();
        List<Long> all = new ArrayList<>(cleanMembers);
        all.add(owner);
        locks.lockUsers(all);
        accounts.requireActiveLocked(owner);
        long id = repository.create("GROUP", null, groupName, owner);
        List<Long> activeAdded = new ArrayList<>();
        activeAdded.add(owner);
        repository.addMember(id, owner, "OWNER", 0);
        for (long member : cleanMembers) {
            if (repository.active(member)) {
                repository.addMember(id, member, "MEMBER", 0);
                activeAdded.add(member);
            }
        }
        events.publishEvent(new ChatConversationsChanged(activeAdded));
        return Long.toString(id);
    }

    public PageResult<ChatConversation> list(long viewer, PageRequest page) {
        ChatInput.positive(viewer);
        accounts.requireActive(viewer);
        return new PageResult<>(render(viewer, repository.list(viewer, page)), repository.total(viewer), page.page(), page.pageSize());
    }

    public ChatConversation get(long viewer, long conversationId) {
        access.member(viewer, conversationId);
        return render(viewer, repository.list(viewer, new PageRequest(1, 1), conversationId)).get(0);
    }

    private List<ChatConversation> render(long viewer, List<ChatRepository.ListRow> rows) {
        return render(viewer, rows, false);
    }

    private List<ChatConversation> render(long viewer, List<ChatRepository.ListRow> rows, boolean locked) {
        List<Long> peers = rows.stream().filter(row -> row.peer() != null).map(row -> Long.parseLong(row.peer().id())).toList();
        var friends = locked ? relationships.friendsLocked(viewer, peers) : relationships.relationships(viewer, peers).entrySet().stream()
                .filter(entry -> entry.getValue().friend()).map(Map.Entry::getKey).collect(Collectors.toSet());
        var messages = repository.messages(rows.stream().map(ChatRepository.ListRow::lastId).filter(id -> id > 0).toList());
        Map<String, ChatMessage> rendered = rendering.render(viewer, messages.values()).stream()
                .collect(Collectors.toMap(ChatMessage::id, Function.identity()));
        return rows.stream().map(row -> {
            var conversation = row.conversation();
            ChatMessage last = rendered.get(Long.toString(row.lastId()));
            boolean isDirect = "DIRECT".equals(conversation.type());
            boolean isFriend = !isDirect || (row.peer() != null && friends.contains(Long.parseLong(row.peer().id())));
            int strangerQuotaRemaining = (!isDirect || isFriend) ? -1 : (!row.peerActive() || row.sentByViewer() >= 1 ? 0 : 1);
            boolean readOnly = isDirect && (row.peer() == null || !row.peerActive() || (!isFriend && row.sentByViewer() >= 1));
            return new ChatConversation(Long.toString(conversation.id()), conversation.type(), conversation.name(),
                    conversation.owner() == null ? null : Long.toString(conversation.owner()), conversation.avatar(), row.peer(),
                    readOnly, row.unread(), last, last == null ? null : last.createdAt(),
                    isFriend, strangerQuotaRemaining);
        }).toList();
    }
}
