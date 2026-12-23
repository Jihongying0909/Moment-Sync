package com.momentsync.admin;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/comments")
class AdminCommentController {
    private final AdminComments comments;

    private final CurrentUserProvider currentUser;

    AdminCommentController(AdminComments comments, CurrentUserProvider currentUser) {
        this.comments = comments;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<AdminCommentRepository.Row>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) Long postId, @RequestParam(required = false) Long authorId,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (postId != null) RequestValues.positiveId(postId);
        if (authorId != null) RequestValues.positiveId(authorId);
        return ApiResponse.success(comments.list(RequestValues.limited(keyword, "关键词", 100), postId, authorId,
                new PageRequest(page, pageSize), currentUser.requireUserId()));
    }

    @DeleteMapping("/{id}")
    ApiResponse<AdminStatus> delete(@PathVariable long id) {
        return ApiResponse.success(comments.delete(RequestValues.positiveId(id), currentUser.requireUserId()));
    }
}
