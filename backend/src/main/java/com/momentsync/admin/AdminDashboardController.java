package com.momentsync.admin;

import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AdminDashboardController {
    private final AdminDashboard dashboard;

    AdminDashboardController(AdminDashboard dashboard) {
        this.dashboard = dashboard;
    }

    @GetMapping("/api/admin/dashboard")
    ApiResponse<AdminDashboard.Dashboard> dashboard() {
        return ApiResponse.success(dashboard.read());
    }
}
