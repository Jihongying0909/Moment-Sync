package com.momentsync.memory;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;

import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/memories")
class MemoryController {
    private final MemoryService memory;
    private final CurrentUserProvider users;

    MemoryController(MemoryService memory, CurrentUserProvider users) {
        this.memory = memory;
        this.users = users;
    }

    @GetMapping("/timeline")
    ApiResponse<?> timeline(@RequestParam Map<String, String> query) {
        return ApiResponse.success(memory.timeline(users.requireUserId(), query));
    }

    @GetMapping("/capsules")
    ApiResponse<?> capsules() {
        return ApiResponse.success(memory.capsules(users.requireUserId()));
    }

    @GetMapping("/annual-report")
    ApiResponse<?> annual(@RequestParam(required = false) String year) {
        return ApiResponse.success(memory.annual(users.requireUserId(), year));
    }
}
