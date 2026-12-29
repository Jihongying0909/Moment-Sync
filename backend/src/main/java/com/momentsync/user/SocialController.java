package com.momentsync.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.StrictJsonBody;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SocialController {
    private final SocialService social;
    private final CurrentUserProvider currentUser;

    SocialController(SocialService social, CurrentUserProvider currentUser) {
        this.social = social;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/users/{id}/follow")
    ApiResponse<Void> follow(@PathVariable long id) {
        social.follow(currentUser.requireUserId(), id);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/api/users/{id}/follow")
    ApiResponse<Void> unfollow(@PathVariable long id) {
        social.unfollow(currentUser.requireUserId(), id);
        return ApiResponse.success(null);
    }

    @GetMapping("/api/users/{id}/following")
    ApiResponse<PageResult<AuthorResponse>> following(@PathVariable long id, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(social.following(id, new PageRequest(page, pageSize)));
    }

    @GetMapping("/api/users/{id}/followers")
    ApiResponse<PageResult<FollowerResponse>> followers(@PathVariable long id, @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(social.followers(currentUser.requireUserId(), id, new PageRequest(page, pageSize)));
    }

    @PostMapping("/api/friends/requests")
    ApiResponse<FriendRequestResponse> request(@RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        var request = FriendRequestInput.from(body);
        return ApiResponse.success(social.request(currentUser.requireUserId(), request.receiverId(), request.message()));
    }

    @GetMapping("/api/friends/requests")
    ApiResponse<PageResult<FriendRequestResponse>> requests(@RequestParam(defaultValue = "incoming") String direction, @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(social.requests(currentUser.requireUserId(), direction, status, new PageRequest(page, pageSize)));
    }

    @PatchMapping("/api/friends/requests/{id}")
    ApiResponse<FriendRequestResponse> decide(@PathVariable long id, @RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        requireObject(body);
        JsonNode action = body.get("action");
        if (action == null || !action.isTextual()) {
            throw ApiException.invalid("action 必须为 ACCEPT 或 REJECT");
        }
        return ApiResponse.success(social.decide(currentUser.requireUserId(), id, action.textValue()));
    }

    @GetMapping("/api/friends")
    ApiResponse<PageResult<AuthorResponse>> friends(@RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(social.friends(currentUser.requireUserId(), new PageRequest(page, pageSize)));
    }

    @DeleteMapping("/api/friends/{friendId}")
    ApiResponse<Void> unfriend(@PathVariable long friendId) {
        social.unfriend(currentUser.requireUserId(), friendId);
        return ApiResponse.success(null);
    }

    private static void requireObject(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw ApiException.invalid("请求体必须为 JSON 对象");
        }
    }
}
