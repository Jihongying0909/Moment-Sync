package com.momentsync.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/agent")
class AgentController {
    private final AgentPolish polish;
    private final AgentChat chat;
    private final CurrentUserProvider users;

    AgentController(AgentPolish polish, AgentChat chat, CurrentUserProvider users) {
        this.polish = polish;
        this.chat = chat;
        this.users = users;
    }

    @PostMapping("/polish")
    ApiResponse<AgentPolish.Result> polish(@RequestBody JsonNode body) {
        return ApiResponse.success(polish.polish(users.requireUserId(), PolishDraft.from(body)));
    }

    @PostMapping("/chat")
    ApiResponse<AgentChat.Result> chat(@RequestBody JsonNode body) {
        return ApiResponse.success(chat.chat(users.requireUserId(), ChatInput.from(body)));
    }
}
