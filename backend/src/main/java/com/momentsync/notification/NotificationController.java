package com.momentsync.notification;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class NotificationController {
    private final NotificationService notifications;
    private final CurrentUserProvider currentUser;

    NotificationController(NotificationService notifications, CurrentUserProvider currentUser) {
        this.notifications = notifications;
        this.currentUser = currentUser;
    }

    @GetMapping("/api/notifications")
    ApiResponse<PageResult<NotificationResponse>> list(@RequestParam(required = false) String category,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        NotificationCategory filter = null;
        if (category != null) {
            try {
                filter = NotificationCategory.valueOf(category);
            } catch (IllegalArgumentException exception) {
                throw ApiException.invalid("category 无效");
            }
        }
        return ApiResponse.success(notifications.list(currentUser.requireUserId(), filter, new PageRequest(page, pageSize)));
    }

    @GetMapping("/api/notifications/unread-count")
    ApiResponse<UnreadCount> count() {
        return ApiResponse.success(new UnreadCount(notifications.unreadCount(currentUser.requireUserId())));
    }

    @PutMapping("/api/notifications/{id}/read")
    ApiResponse<NotificationService.ReadSummary> readOne(@PathVariable long id) {
        return ApiResponse.success(notifications.readOne(currentUser.requireUserId(), id));
    }

    @PutMapping("/api/notifications/read-all")
    ApiResponse<NotificationService.ReadSummary> readAll() {
        return ApiResponse.success(notifications.readAll(currentUser.requireUserId()));
    }

    record UnreadCount(long count) {}
}
