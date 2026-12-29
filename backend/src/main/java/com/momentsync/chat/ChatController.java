package com.momentsync.chat;

import java.util.List;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.StrictJsonBody;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/chats/conversations")
class ChatController {
    private final CurrentUserProvider currentUser;
    private final ChatConversations conversations;
    private final ChatMembers members;
    private final ChatMessages messages;

    ChatController(CurrentUserProvider currentUser, ChatConversations conversations, ChatMembers members, ChatMessages messages) {
        this.currentUser = currentUser;
        this.conversations = conversations;
        this.members = members;
        this.messages = messages;
    }

    @GetMapping
    ApiResponse<PageResult<ChatConversation>> list(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(conversations.list(currentUser.requireUserId(), new PageRequest(page, pageSize)));
    }

    @PostMapping
    ApiResponse<ChatConversation> create(@RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        long viewer = currentUser.requireUserId();
        String type = ChatInput.text(body, "type", true);
        return switch (type) {
            case "DIRECT" -> ApiResponse.success(conversations.openDirect(viewer, ChatInput.id(ChatInput.text(body, "userId", true))));
            case "GROUP" -> ApiResponse.success(conversations.createGroup(viewer, ChatInput.text(body, "name", true), ChatInput.ids(body, "memberIds")));
            default -> throw ApiException.invalid("type 必须为 DIRECT 或 GROUP");
        };
    }

    @GetMapping("/{id}/members")
    ApiResponse<List<ChatMember>> roster(@PathVariable String id) {
        return ApiResponse.success(members.list(currentUser.requireUserId(), ChatInput.id(id)));
    }

    @PatchMapping("/{id}/members")
    ApiResponse<Void> rename(@PathVariable String id, @RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        members.rename(currentUser.requireUserId(), ChatInput.id(id), ChatInput.text(body, "name", true));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/members")
    ApiResponse<Void> invite(@PathVariable String id, @RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        members.invite(currentUser.requireUserId(), ChatInput.id(id), ChatInput.ids(body, "userIds"));
        return ApiResponse.success(null);
    }

    @DeleteMapping("/{id}/members")
    ApiResponse<Void> leave(@PathVariable String id) {
        members.leave(currentUser.requireUserId(), ChatInput.id(id));
        return ApiResponse.success(null);
    }

    @DeleteMapping("/{id}/members/{userId}")
    ApiResponse<Void> kick(@PathVariable String id, @PathVariable String userId) {
        members.kick(currentUser.requireUserId(), ChatInput.id(id), ChatInput.id(userId));
        return ApiResponse.success(null);
    }

    @GetMapping("/{id}/messages")
    ApiResponse<ChatHistory> history(@PathVariable String id, @RequestParam(required = false) String beforeId,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(messages.history(currentUser.requireUserId(), ChatInput.id(id),
                beforeId == null ? null : ChatInput.id(beforeId), pageSize));
    }

    @GetMapping("/{id}/archive")
    ApiResponse<ChatHistory> archive(@PathVariable String id, @RequestParam(required=false) String beforeId,
            @RequestParam(required=false) String day, @RequestParam(defaultValue="false") boolean images) {
        java.time.LocalDate date;
        try { date = day == null ? null : java.time.LocalDate.parse(day); }
        catch (java.time.DateTimeException invalid) { throw ApiException.invalid("日期格式应为 yyyy-MM-dd"); }
        return ApiResponse.success(messages.archive(currentUser.requireUserId(), ChatInput.id(id),
                beforeId == null ? null : ChatInput.id(beforeId), date, images));
    }

    @PostMapping("/{id}/messages")
    ApiResponse<ChatMessage> send(@PathVariable String id, @RequestBody StrictJsonBody body) {
        var command = ChatInput.message(body.value(), null);
        return ApiResponse.success(messages.send(currentUser.requireUserId(), ChatInput.id(id), command));
    }

    @PutMapping("/{id}/messages")
    ApiResponse<ChatRead> read(@PathVariable String id, @RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        return ApiResponse.success(messages.markRead(currentUser.requireUserId(), ChatInput.id(id),
                ChatInput.id(ChatInput.text(body, "lastReadMessageId", true))));
    }
}
