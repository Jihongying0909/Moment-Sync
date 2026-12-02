package com.momentsync.admin;

import java.util.Set;

import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/circles")
class AdminCircleController {
    private final AdminCircles circles;

    AdminCircleController(AdminCircles circles) {
        this.circles = circles;
    }

    @GetMapping
    ApiResponse<PageResult<AdminCircles.Row>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (status != null) RequestValues.choice(status, "圈子状态", Set.of("ACTIVE", "DISABLED"));
        return ApiResponse.success(circles.list(RequestValues.limited(keyword, "关键词", 100), status,
                new PageRequest(page, pageSize)));
    }
}
