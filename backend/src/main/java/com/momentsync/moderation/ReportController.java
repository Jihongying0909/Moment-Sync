package com.momentsync.moderation;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import static com.momentsync.web.RequestValues.positiveId;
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
    @GetMapping("/api/admin/reports")
    ApiResponse<PageResult<ReportRow>> adminReports(@RequestParam(required = false) String status,
            @RequestParam(required = false) String targetType, @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(reports.list(ReportFilter.from(status, targetType, page, pageSize),
                currentUser.requireUserId()));
    }

    @GetMapping("/api/circles/{circleId}/reports")
    ApiResponse<PageResult<ReportRow>> circleReports(@PathVariable long circleId,
            @RequestParam(required = false) String status, @RequestParam(required = false) String targetType,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(reports.listInCircle(circleId, currentUser.requireUserId(),
                ReportFilter.from(status, targetType, page, pageSize)));
    }

    @PatchMapping("/api/admin/reports/{id}")
    ApiResponse<ReportService.Processed> handleAdmin(@PathVariable long id, @RequestBody JsonNode body) {
        return ApiResponse.success(reports.handleAdmin(positiveId(id), currentUser.requireUserId(),
                ReportAction.parse(text(body, "action", 20, true)), text(body, "note", 300, false)));
    }

    @PatchMapping("/api/circles/{circleId}/reports/{id}")
    ApiResponse<ReportService.Processed> handleCircle(@PathVariable long circleId, @PathVariable long id,
            @RequestBody JsonNode body) {
        return ApiResponse.success(reports.handleCircle(positiveId(circleId), positiveId(id), currentUser.requireUserId(),
                ReportAction.parse(text(body, "action", 20, true)), text(body, "note", 300, false)));
    }
}
