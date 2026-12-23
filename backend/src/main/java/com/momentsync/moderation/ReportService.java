package com.momentsync.moderation;

import java.util.List;
import java.util.Objects;

import com.momentsync.admin.AdminAudit;
import com.momentsync.circle.CircleService;
import com.momentsync.media.MediaAssets;
import com.momentsync.notification.NotificationCommand;
import com.momentsync.notification.NotificationService;
import com.momentsync.notification.NotificationType;
import com.momentsync.post.PostVisibility;
import com.momentsync.user.UserLocks;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ReportService {
    private final ReportRepository reports;

    private final CircleService circles;

    private final ModeratedContent content;
    private final AdminAudit audit;
    private final NotificationService notifications;
    private final UserLocks users;
    private final MediaAssets media;

    ReportService(ReportRepository reports, CircleService circles, ModeratedContent content, AdminAudit audit,
            NotificationService notifications, UserLocks users, MediaAssets media) {
        this.reports = reports;
        this.circles = circles;
        this.content = content;
        this.audit = audit;
        this.notifications = notifications;
        this.users = users;
        this.media = media;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Submitted submit(long reporter, ReportTarget type, long targetId, String reason) {
        long postId = reports.postId(type, targetId);
        // 圈内处置按圈子、印记、举报的顺序加锁。
        Long expectedCircle = reports.circleBeforePostLock(postId);
        content.lockPost(postId).orElseThrow(ReportRepository::missing);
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
    PageResult<ReportRow> list(ReportFilter filter, long admin) {
        return preview(reports.list(filter, null, null), admin, "R");
    }

    @Transactional(readOnly = true)
    PageResult<ReportRow> listInCircle(long circleId, long viewer, ReportFilter filter) {
        circles.checkManager(circleId, viewer);
        return preview(reports.list(filter, circleId, viewer), viewer, "C");
    }

    private PageResult<ReportRow> preview(PageResult<ReportRow> page, long viewer, String context) {
        var issuer = media.issuer(viewer);
        return new PageResult<>(page.items().stream().map(row -> row.withImageUrls(
                preview(row.imageUrls(), issuer, context, row.targetId()))).toList(),
                page.total(), page.page(), page.pageSize());
    }

    private static List<String> preview(List<String> sources, MediaAssets.TicketIssuer issuer, String context,
            String commentId) {
        if (sources == null || sources.isEmpty()) return List.of();
        long id = Long.parseLong(commentId);
        return sources.stream().map(source -> issuer.url(source, context, id)).toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Processed handleAdmin(long reportId, long admin, ReportAction action, String note) {
        var before = reports.report(reportId, false);
        if (action == ReportAction.REMOVE_POST) throw forbiddenAction();
        // 先锁印记，再锁举报，与提交及其他处理请求保持一致。
        var postStatus = reports.findPostId(before.type(), before.targetId()).flatMap(content::lockPost);
        var report = reports.report(reportId, true);
        verifyAction(report, action);
        switch (action) {
            case OFFLINE -> {
                if (postStatus.filter("PUBLISHED"::equals).isPresent()) {
                    content.updatePostStatus(report.targetId(), "OFFLINE");
                }
            }
            case DELETE_COMMENT -> {
                if (postStatus.isPresent() && content.lockCommentAfterPost(report.targetId()).filter("PUBLISHED"::equals).isPresent()) {
                    content.deleteComment(report.targetId());
                }
            }
            case REJECT -> { }
            default -> throw forbiddenAction();
        }
        return finish(report, admin, action, note, true);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Processed handleCircle(long circleId, long reportId, long viewer, ReportAction action, String note) {
        circles.requireManager(circleId, viewer);
        var before = reports.report(reportId, false);
        if (!Objects.equals(before.circleId(), circleId)) throw ReportRepository.missing();
        long postId = reports.postId(before.type(), before.targetId());
        content.lockPost(postId).orElseThrow(ReportRepository::missing);
        var report = reports.report(reportId, true);
        if (!Objects.equals(report.circleId(), circleId)) throw ReportRepository.missing();
        requirePending(report);
        Long currentCircle = reports.readableCircle(report.type(), report.targetId(), postId, viewer);
        if (!Objects.equals(currentCircle, circleId)) throw ReportRepository.missing();
        if (action != ReportAction.REJECT && action != ReportAction.REMOVE_POST) throw forbiddenAction();
        verifyAction(report, action);
        if (action == ReportAction.REMOVE_POST) circles.removeReportedPost(circleId, postId, viewer);
        return finish(report, viewer, action, note, false);
    }

    private Processed finish(ReportRepository.StoredReport report, long handler, ReportAction action, String note,
            boolean fromAdmin) {
        users.lockUsers(List.of(handler, report.reporter()));
        var handledAt = PostVisibility.now();
        reports.finish(report, handler, action, note.isEmpty() ? null : note, handledAt);
        if (fromAdmin) audit.record(handler, "REPORT_RESOLVE", "REPORT", report.id(), action.name());
        if (reports.activeReporter(report.reporter())) {
            notifications.send(new NotificationCommand(report.reporter(), null, NotificationType.REPORT_RESOLVED,
                    "REPORT", report.id(), action.notification));
        }
        return new Processed(Long.toString(report.id()), action.status, handledAt.format(ReportRepository.TIME));
    }

    private static void verifyAction(ReportRepository.StoredReport report, ReportAction action) {
        requirePending(report);
        if (action.target != null && action.target != report.type()) {
            throw ApiException.invalid("动作与举报对象类型不匹配");
        }
    }

    private static void requirePending(ReportRepository.StoredReport report) {
        if (!"PENDING".equals(report.status())) throw new ApiException(409, 40901, "这条举报已处理");
    }

    private static ApiException forbiddenAction() {
        return new ApiException(403, 40301, "当前角色不能执行这项处理");
    }

    record Processed(String id, String status, String handledAt) {}

    record Submitted(String id, String status) {}
}
