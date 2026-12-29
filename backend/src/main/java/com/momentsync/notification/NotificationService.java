package com.momentsync.notification;

import java.util.Set;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {
    private static final int READ_BATCH_SIZE = 500;
    private static final Set<String> TARGETS = Set.of(
            "USER", "FRIEND_REQUEST", "POST", "COMMENT", "REPORT", "CAPSULE", "SCENERY_SPOT");
    private final NotificationRepository notifications;
    private final ApplicationEventPublisher events;

    public NotificationService(NotificationRepository notifications, ApplicationEventPublisher events) {
        this.notifications = notifications;
        this.events = events;
    }

    @Transactional
    public void send(NotificationCommand command) {
        if (command == null || command.userId() <= 0 || command.type() == null
                || (command.actorId() != null && command.actorId() <= 0)
                || command.content() == null || command.content().isBlank()
                || command.content().codePointCount(0, command.content().length()) > 300) {
            throw ApiException.invalid("通知参数无效，正文须为 1–300 个字符");
        }
        if ((command.targetType() == null) != (command.targetId() == null)
                || (command.targetType() != null && (!TARGETS.contains(command.targetType()) || command.targetId() <= 0))) {
            throw ApiException.invalid("通知目标须为受支持的类型和正整数 ID");
        }
        requireActive(command.userId());
        if (command.actorId() != null && !notifications.actorExists(command.actorId())) {
            throw ApiException.invalid("通知发起者不存在");
        }
        if (command.actorId() != null && command.actorId() == command.userId()) {
            return;
        }
        notifications.insert(command);
        events.publishEvent(new NotificationChanged(command.userId()));
    }

    @Transactional(readOnly = true)
    public PageResult<NotificationResponse> list(long user, NotificationCategory category, PageRequest page) {
        requireActive(user);
        return notifications.list(user, category, page);
    }

    /** Fresh transaction also works from AFTER_COMMIT when the original resources remain bound. */
    @Transactional(readOnly = true, propagation = Propagation.REQUIRES_NEW)
    public long unreadCount(long user) {
        requireActive(user);
        return notifications.unread(user);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ReadSummary readOne(long user, long id) {
        requireActive(user);
        if (id <= 0) throw ApiException.invalid("通知 ID 必须为正整数");
        int updated = notifications.markVisibleRead(user, java.util.List.of(id));
        if (updated > 0) events.publishEvent(new NotificationChanged(user));
        return new ReadSummary(updated, notifications.unread(user));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ReadSummary readAll(long user) {
        requireActive(user);
        // Allocation order can differ from commit order. Freeze membership in one consistent read.
        var ids = notifications.visibleUnreadIds(user);
        int updated = 0;
        for (int start = 0; start < ids.size(); start += READ_BATCH_SIZE) {
            updated += notifications.markVisibleRead(user, ids.subList(start, Math.min(start + READ_BATCH_SIZE, ids.size())));
        }
        if (updated > 0) {
            events.publishEvent(new NotificationChanged(user));
        }
        return new ReadSummary(updated, notifications.unread(user));
    }

    private void requireActive(long user) {
        if (user <= 0) {
            throw ApiException.invalid("用户 ID 必须为正整数");
        }
        if (!notifications.active(user)) {
            throw new ApiException(404, 40401, "用户不存在或不可用");
        }
    }

    public record ReadSummary(long updatedCount, long unreadCount) {}
}
