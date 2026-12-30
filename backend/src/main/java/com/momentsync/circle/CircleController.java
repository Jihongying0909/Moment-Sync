package com.momentsync.circle;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/circles")
class CircleController {
    private final CircleService circles;
    private final CurrentUserProvider users;

    CircleController(CircleService circles, CurrentUserProvider users) {
        this.circles = circles;
        this.users = users;
    }

    @GetMapping
    ApiResponse<PageResult<CircleResponse>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String joined, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        Boolean member = joined == null ? null : switch (joined) {
            case "true" -> true;
            case "false" -> false;
            default -> throw ApiException.invalid("joined 须为 true 或 false");
        };
        return ApiResponse.success(circles.list(users.requireUserId(), keyword, member, new PageRequest(page, pageSize)));
    }

    @GetMapping("/{id}")
    ApiResponse<CircleResponse.Detail> detail(@PathVariable long id,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(circles.detail(id, users.requireUserId(), new PageRequest(page, pageSize)));
    }

    @PostMapping
    ApiResponse<CircleResponse> create(@RequestBody JsonNode body) {
        return ApiResponse.success(circles.create(users.requireUserId(), CircleInput.from(body)));
    }

    @PutMapping("/{id}")
    ApiResponse<CircleResponse> edit(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(circles.edit(id, users.requireUserId(), CircleInput.from(body)));
    }

    @PostMapping("/{id}/members")
    ApiResponse<CircleResponse.Membership> join(@PathVariable long id) {
        return ApiResponse.success(circles.join(id, users.requireUserId()));
    }

    @DeleteMapping("/{id}/members/me")
    ApiResponse<CircleResponse.Membership> leave(@PathVariable long id) {
        return ApiResponse.success(circles.leave(id, users.requireUserId()));
    }

    @DeleteMapping("/{id}")
    ApiResponse<java.util.Map<String, Object>> dissolve(@PathVariable long id) {
        circles.dissolve(id, users.requireUserId());
        return ApiResponse.success(java.util.Map.of("dissolved", true));
    }

    @PutMapping("/{id}/posts/{postId}/pin")
    ApiResponse<CircleResponse.Pin> pin(@PathVariable long id, @PathVariable long postId, @RequestBody JsonNode body) {
        JsonNode pinned = body.path("pinned");
        if (!body.isObject() || !pinned.isBoolean()) {
            throw ApiException.invalid("pinned 须为布尔值");
        }
        return ApiResponse.success(circles.pin(id, postId, users.requireUserId(), pinned.booleanValue()));
    }

    @DeleteMapping("/{id}/posts/{postId}")
    ApiResponse<CircleResponse.Removal> remove(@PathVariable long id, @PathVariable long postId) {
        return ApiResponse.success(circles.remove(id, postId, users.requireUserId()));
    }
}
