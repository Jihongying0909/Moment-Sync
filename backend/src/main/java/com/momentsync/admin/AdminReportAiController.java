package com.momentsync.admin;

import com.momentsync.web.ApiResponse;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/reports")
class AdminReportAiController {
    private final AdminReportAiService service;

    AdminReportAiController(AdminReportAiService service) {
        this.service = service;
    }

    @PostMapping("/{reportId}/ai-suggest")
    ApiResponse<AdminReportAiService.Suggestion> suggest(@PathVariable long reportId) {
        return ApiResponse.success(service.suggest(RequestValues.positiveId(reportId)));
    }
}
