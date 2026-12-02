package com.momentsync.moderation;

import java.util.Objects;

import com.momentsync.circle.CircleService;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ReportService {
    private final ReportRepository reports;

    private final CircleService circles;

    ReportService(ReportRepository reports, CircleService circles) {
        this.reports = reports;
        this.circles = circles;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Submitted submit(long reporter, ReportTarget type, long targetId, String reason) {
        long postId = reports.postId(type, targetId);
        // 圈内处置按圈子、印记、举报的顺序加锁。
        Long expectedCircle = reports.circleBeforePostLock(postId);
        reports.lockPost(postId);
        Long circle = reports.readableCircle(type, targetId, postId, reporter);
        if (!Objects.equals(expectedCircle, circle)) {
            throw new ApiException(409, 40901, "印记所属圈子已变化，请重新提交");
        }
        if (reports.pending(reporter, type, targetId)) {
            throw new ApiException(409, 40901, "已有待处理的举报");
        }
        return new Submitted(Long.toString(reports.insert(reporter, type, targetId, circle, reason)), "PENDING");
    }

    @Transactional(readOnly = true)
    PageResult<ReportRow> list(ReportFilter filter) {
        return reports.list(filter, null, null);
    }

    @Transactional(readOnly = true)
    PageResult<ReportRow> listInCircle(long circleId, long viewer, ReportFilter filter) {
        circles.checkManager(circleId, viewer);
        return reports.list(filter, circleId, viewer);
    }

    record Submitted(String id, String status) {}
}
