package com.momentsync.admin;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminCircles {
    private final AdminCircleRepository circles;

    private final AdminAudit audit;

    AdminCircles(AdminCircleRepository circles, AdminAudit audit) {
        this.circles = circles;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<AdminCircleRepository.Row> list(String keyword, String status, PageRequest page) {
        return circles.list(keyword, status, page);
    }

    @Transactional(readOnly = true)
    AdminCircleRepository.Detail detail(long id) {
        return circles.detail(id);
    }

    @Transactional
    AdminStatus updateStatus(long id, String status, long admin) {
        String previous = circles.lockStatus(id)
                .orElseThrow(() -> new ApiException(404, 40401, "圈子不存在"));
        if (!status.equals(previous)) {
            circles.updateStatus(id, status);
            audit.record(admin, "CIRCLE_STATUS", "CIRCLE", id, previous + " → " + status);
        }
        return new AdminStatus(id, status);
    }

}
