package com.momentsync.admin;

import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/agent")
class AdminAgentController {
    private final AdminAgentService service;

    AdminAgentController(AdminAgentService service) {
        this.service = service;
    }

    @GetMapping("/daily-brief")
    ApiResponse<AdminAgentService.Brief> dailyBrief() {
        return ApiResponse.success(service.brief());
    }
}
