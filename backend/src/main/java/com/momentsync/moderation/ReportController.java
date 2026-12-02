package com.momentsync.moderation;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import static com.momentsync.web.RequestValues.stringId;
import static com.momentsync.web.RequestValues.text;

@RestController
class ReportController {
    private final ReportService reports;
    private final CurrentUserProvider currentUser;

    ReportController(ReportService reports, CurrentUserProvider currentUser) {
        this.reports = reports;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/reports")
    ApiResponse<ReportService.Submitted> submit(@RequestBody JsonNode body) {
        var type = ReportTarget.parse(text(body, "targetType", 20, true));
        return ApiResponse.success(reports.submit(currentUser.requireUserId(), type,
                stringId(body.path("targetId")), text(body, "reason", 200, true)));
    }
}
