package com.momentsync.scenery;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;

import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/scenery/postcards")
class SceneryPostcardController {
    private final SceneryPostcardService postcards;
    private final CurrentUserProvider users;

    SceneryPostcardController(SceneryPostcardService postcards, CurrentUserProvider users) {
        this.postcards = postcards;
        this.users = users;
    }

    @PostMapping
    ApiResponse<SceneryPostcardService.Saved> save(@RequestBody JsonNode body) {
        return ApiResponse.success(
                postcards.save(users.requireUserId(), SceneryPostcardRequest.from(body)));
    }

    @GetMapping("/mine")
    ApiResponse<SceneryPostcardService.Page> mine(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(postcards.mine(users.requireUserId(), page, size));
    }
}
