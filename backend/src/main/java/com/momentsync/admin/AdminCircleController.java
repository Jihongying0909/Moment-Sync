package com.momentsync.admin;

import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/circles")
class AdminCircleController {
    private final AdminCircles circles;

    private final CurrentUserProvider currentUser;

    AdminCircleController(AdminCircles circles, CurrentUserProvider currentUser) {
        this.circles = circles;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<AdminCircleRepository.Row>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (status != null) RequestValues.choice(status, "圈子状态", Set.of("ACTIVE", "DISABLED"));
        return ApiResponse.success(circles.list(RequestValues.limited(keyword, "关键词", 100), status,
                new PageRequest(page, pageSize)));
    }

    @GetMapping("/{id}")
    ApiResponse<AdminCircleRepository.Detail> detail(@PathVariable long id) {
        return ApiResponse.success(circles.detail(RequestValues.positiveId(id)));
    }

    @PatchMapping("/{id}/status")
    ApiResponse<AdminStatus> status(@PathVariable long id, @RequestBody JsonNode body) {
        String status = RequestValues.choice(RequestValues.text(body, "status", 20, true),
                "圈子状态", Set.of("ACTIVE", "DISABLED"));
        return ApiResponse.success(circles.updateStatus(RequestValues.positiveId(id), status, currentUser.requireUserId()));
    }
}
