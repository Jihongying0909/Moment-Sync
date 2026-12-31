package com.momentsync.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/agent")
class AdminAgentController {
    private final AdminAgentService service;

    AdminAgentController(AdminAgentService service) {
        this.service = service;
    }

    @GetMapping("/daily-brief")
    ApiResponse<AdminAgentService.Brief> dailyBrief(@RequestParam(defaultValue = "false") boolean refresh) {
        return ApiResponse.success(service.brief(refresh));
    }

    @PostMapping("/query")
    ApiResponse<AdminAgentService.QueryResult> query(@RequestBody JsonNode body) {
        return ApiResponse.success(service.query(body));
    }
}
