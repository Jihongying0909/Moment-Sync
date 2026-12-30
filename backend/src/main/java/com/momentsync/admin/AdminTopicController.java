package com.momentsync.admin;

import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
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
@RequestMapping("/api/admin/topics")
class AdminTopicController {
    private final AdminTopics topics;

    private final CurrentUserProvider currentUser;

    AdminTopicController(AdminTopics topics, CurrentUserProvider currentUser) {
        this.topics = topics;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<AdminTopicRepository.Row>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (status != null) RequestValues.choice(status, "话题状态", Set.of("ACTIVE", "DISABLED"));
        return ApiResponse.success(topics.list(RequestValues.limited(keyword, "关键词", 100), status,
                new PageRequest(page, pageSize)));
    }

    @GetMapping("/{id}")
    ApiResponse<AdminTopicRepository.Detail> detail(@PathVariable long id) {
        return ApiResponse.success(topics.detail(RequestValues.positiveId(id)));
    }

    @PostMapping
    ApiResponse<AdminTopicRepository.Row> create(@RequestBody JsonNode body) {
        return ApiResponse.success(topics.create(AdminTopicInput.from(body), currentUser.requireUserId()));
    }

    @PutMapping("/{id}")
    ApiResponse<AdminTopicRepository.Row> edit(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(topics.edit(RequestValues.positiveId(id), AdminTopicInput.from(body),
                currentUser.requireUserId()));
    }

    @PatchMapping("/{id}/status")
    ApiResponse<AdminStatus> updateStatus(@PathVariable long id, @RequestBody JsonNode body) {
        String status = RequestValues.choice(RequestValues.text(body, "status", 20, true),
                "话题状态", Set.of("ACTIVE", "DISABLED"));
        return ApiResponse.success(topics.updateStatus(RequestValues.positiveId(id), status, currentUser.requireUserId()));
    }
}
