package com.momentsync.moderation;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/sensitive-words")
class SensitiveWordController {
    private final SensitiveWords words;

    private final CurrentUserProvider currentUser;

    SensitiveWordController(SensitiveWords words, CurrentUserProvider currentUser) {
        this.words = words;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<SensitiveWords.Word>> list(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(words.list(new PageRequest(page, pageSize)));
    }

    @PostMapping
    ApiResponse<SensitiveWords.Word> add(@RequestBody JsonNode body) {
        return ApiResponse.success(words.add(RequestValues.text(body, "word", 50, true), currentUser.requireUserId()));
    }
}
