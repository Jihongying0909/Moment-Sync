package com.momentsync.admin;

import java.io.IOException;
import java.time.LocalDate;
import java.util.Set;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
class AdminController {
    private final AdminRepository admin;
    private final AdminPostService postService;

    private final AdminAccountService accounts;
    private final CurrentUserProvider currentUser;

    AdminController(AdminRepository admin, AdminPostService postService, AdminAccountService accounts,
            CurrentUserProvider currentUser) {
        this.admin = admin;
        this.postService = postService;
        this.accounts = accounts;
        this.currentUser = currentUser;
    }

    @GetMapping("/users")
    ApiResponse<PageResult<AdminRepository.UserRow>> users(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String status, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        String query = keyword.strip();
        if (query.codePointCount(0, query.length()) > 100) {
            throw ApiException.invalid("关键词最多 100 个字符");
        }
        if (status != null && !status.equals("ACTIVE") && !status.equals("DISABLED")) {
            throw ApiException.invalid("账号状态须为 ACTIVE 或 DISABLED");
        }
        return ApiResponse.success(admin.users(query, status, new PageRequest(page, pageSize)));
    }

    @GetMapping("/users/{id}")
    ApiResponse<AdminRepository.UserDetail> userDetail(@PathVariable long id) {
        return ApiResponse.success(accounts.detail(RequestValues.positiveId(id)));
    }

    @PatchMapping("/users/{id}/status")
    ApiResponse<AdminStatus> updateUserStatus(@PathVariable long id, @RequestBody StatusRequest request) {
        return ApiResponse.success(accounts.updateStatus(RequestValues.positiveId(id),
                RequestValues.choice(request.status(), "账号状态", Set.of("ACTIVE", "DISABLED")),
                currentUser.requireUserId()));
    }

    @GetMapping("/posts")
    ApiResponse<PageResult<AdminRepository.PostRow>> posts(@RequestParam(required = false) String visibility,
            @RequestParam(required = false) String status, @RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) Long authorId, @RequestParam(required = false) Long circleId,
            @RequestParam(required = false) String mediaType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdTo,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(admin.posts(new AdminPostQuery(visibility, status, keyword, authorId, circleId,
                mediaType, createdFrom, createdTo, new PageRequest(page, pageSize))));
    }

    @GetMapping("/posts/{id}")
    ApiResponse<AdminRepository.PostDetail> post(@PathVariable long id) {
        requirePositiveId(id);
        return ApiResponse.success(postService.detail(id));
    }

    @PatchMapping("/posts/{id}/status")
    ApiResponse<AdminStatus> updatePostStatus(@PathVariable long id, @RequestBody StatusRequest request) {
        return ApiResponse.success(postService.updateStatus(RequestValues.positiveId(id),
                RequestValues.choice(request.status(), "印记状态", Set.of("PUBLISHED", "OFFLINE")),
                currentUser.requireUserId()));
    }

    @DeleteMapping("/posts/{id}")
    ApiResponse<AdminStatus> deletePost(@PathVariable long id) {
        return ApiResponse.success(postService.delete(RequestValues.positiveId(id), currentUser.requireUserId()));
    }

    @GetMapping("/statistics")
    ApiResponse<AdminRepository.Statistics> statistics() {
        return ApiResponse.success(admin.statistics());
    }

    private static void requirePositiveId(long id) {
        if (id <= 0) {
            throw ApiException.invalid("印记 ID 必须为正整数");
        }
    }

    @JsonDeserialize(using = StatusRequestDeserializer.class)
    record StatusRequest(String status) {}

    static class StatusRequestDeserializer extends JsonDeserializer<StatusRequest> {
        @Override
        public StatusRequest deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            JsonNode body = parser.readValueAsTree();
            if (!body.isObject() || parser.nextToken() != null) {
                return context.reportInputMismatch(StatusRequest.class, "请求体须为单个 JSON 对象");
            }
            return new StatusRequest(body.path("status").textValue());
        }
    }
}
