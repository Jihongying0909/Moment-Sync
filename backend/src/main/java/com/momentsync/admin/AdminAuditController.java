package com.momentsync.admin;

import java.util.Set;

import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AdminAuditController {
    private final AdminAudit audit;

    AdminAuditController(AdminAudit audit) {
        this.audit = audit;
    }

    @GetMapping("/api/admin/audit-logs")
    ApiResponse<PageResult<AdminAudit.Row>> list(@RequestParam(required = false) String action,
            @RequestParam(required = false) Long adminId, @RequestParam(required = false) String targetType,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (adminId != null) RequestValues.positiveId(adminId);
        if (action != null) RequestValues.choice(action, "审计动作", Set.of("USER_STATUS", "POST_STATUS",
                "POST_DELETE", "COMMENT_DELETE", "CIRCLE_STATUS", "TOPIC_CREATE", "TOPIC_UPDATE", "TOPIC_STATUS",
                "REPORT_RESOLVE", "SENSITIVE_WORD_CREATE", "SENSITIVE_WORD_DELETE"));
        if (targetType != null) RequestValues.choice(targetType, "审计对象",
                Set.of("USER", "POST", "COMMENT", "CIRCLE", "TOPIC", "REPORT", "SENSITIVE_WORD"));
        return ApiResponse.success(audit.list(action, adminId, targetType, new PageRequest(page, pageSize)));
    }
}
