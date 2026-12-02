package com.momentsync.config;

import java.util.List;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class CampusConfiguration {
    private final CurrentUserProvider users;
    private final CampusOptions options;

    CampusConfiguration(CurrentUserProvider users, CampusOptions options) {
        this.users = users;
        this.options = options;
    }

    @GetMapping("/api/tags")
    public ApiResponse<List<CampusOptions.Tag>> tags() {
        users.requireUserId();
        return ApiResponse.success(options.tags());
    }

    @GetMapping("/api/moods")
    public ApiResponse<List<String>> moods() {
        users.requireUserId();
        return ApiResponse.success(options.moods());
    }

    @GetMapping("/api/locations")
    public ApiResponse<List<String>> locations() {
        users.requireUserId();
        return ApiResponse.success(options.locations());
    }
}
