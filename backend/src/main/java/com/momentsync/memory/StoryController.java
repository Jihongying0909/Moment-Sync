package com.momentsync.memory;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;

import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/stories")
class StoryController {
    private final StoryService stories;
    private final CurrentUserProvider users;

    StoryController(StoryService stories, CurrentUserProvider users) {
        this.stories = stories;
        this.users = users;
    }

    @GetMapping
    ApiResponse<?> list() {
        return ApiResponse.success(stories.list(users.requireUserId()));
    }

    @GetMapping("/{id}")
    ApiResponse<?> detail(@PathVariable long id) {
        return ApiResponse.success(stories.detail(id, users.requireUserId()));
    }

    @PostMapping
    ApiResponse<?> create(@RequestBody JsonNode body) {
        return ApiResponse.success(stories.create(users.requireUserId(), body));
    }

    @PutMapping("/{id}")
    ApiResponse<?> update(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(stories.update(id, users.requireUserId(), body));
    }

    @DeleteMapping("/{id}")
    ApiResponse<?> delete(@PathVariable long id) {
        stories.delete(id, users.requireUserId());
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/collaborators")
    ApiResponse<?> invite(@PathVariable long id, @RequestBody JsonNode body) {
        Inputs.object(body);
        String role = Inputs.text(body, "role", 20, false);
        if (role != null && !role.equals("EDITOR")) throw ApiException.invalid("协作者角色须为 EDITOR");
        return ApiResponse.success(
                stories.collaborator(id, users.requireUserId(), requiredId(body, "userId"), true));
    }

    @DeleteMapping("/{id}/collaborators")
    ApiResponse<?> remove(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(
                stories.collaborator(id, users.requireUserId(), requiredId(body, "userId"), false));
    }

    @PostMapping("/{id}/posts")
    ApiResponse<?> addPost(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(
                stories.post(
                        id,
                        users.requireUserId(),
                        requiredId(body, "postId"),
                        body.has("sortOrder") ? Inputs.integer(body, "sortOrder", 0, 200) : null,
                        true));
    }

    @DeleteMapping("/{id}/posts")
    ApiResponse<?> removePost(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(
                stories.post(id, users.requireUserId(), requiredId(body, "postId"), null, false));
    }

    private static long requiredId(JsonNode n, String name) {
        Inputs.object(n);
        Long id = Inputs.id(n, name);
        if (id == null) throw ApiException.invalid(name + " 不能为空");
        return id;
    }
}
