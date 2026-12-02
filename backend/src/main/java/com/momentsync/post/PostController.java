package com.momentsync.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PostController {
    private final PostService posts;
    private final CurrentUserProvider users;

    PostController(PostService posts, CurrentUserProvider users) {
        this.posts = posts;
        this.users = users;
    }

    @PostMapping("/api/posts")
    ApiResponse<Object> publish(@RequestBody JsonNode body) {
        return ApiResponse.success(
                posts.publish(users.requireUserId(), CreatePostRequest.from(body)));
    }

    @GetMapping("/api/posts/{id}")
    ApiResponse<PostResponse> detail(@PathVariable long id) {
        return ApiResponse.success(posts.detail(id, users.requireUserId()));
    }

    @PutMapping("/api/posts/{id}")
    ApiResponse<Object> edit(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(
                posts.edit(id, users.requireUserId(), CreatePostRequest.from(body)));
    }

    @DeleteMapping("/api/posts/{id}")
    ApiResponse<Void> delete(@PathVariable long id) {
        posts.delete(id, users.requireUserId());
        return ApiResponse.success(null);
    }
}
