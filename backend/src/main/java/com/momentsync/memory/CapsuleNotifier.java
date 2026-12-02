package com.momentsync.memory;

import com.momentsync.notification.*;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.*;
import java.util.Map;

/**
 * Each marker and notification commit together; post locks serialize competing scheduler instances.
 */
@Component
public class CapsuleNotifier {
    private final NamedParameterJdbcTemplate jdbc;
    private final NotificationService notifications;
    private final Clock clock;
    private final TransactionTemplate transaction;

    CapsuleNotifier(
            NamedParameterJdbcTemplate jdbc,
            NotificationService notifications,
            Clock clock,
            PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.clock = clock;
        this.transaction = new TransactionTemplate(manager);
    }

    @Scheduled(
            fixedDelayString = "${app.capsules.notify-delay-ms:60000}",
            initialDelayString = "${app.capsules.notify-initial-delay-ms:60000}")
    public void notifyDue() {
        var ids =
                jdbc.queryForList(
                        "SELECT p.id FROM post p JOIN `user` u ON u.id=p.user_id WHERE"
                            + " p.status='PUBLISHED' AND p.unlock_at<=:now AND u.status='ACTIVE'"
                            + " AND NOT EXISTS(SELECT 1 FROM capsule_notification n WHERE"
                            + " n.post_id=p.id) ORDER BY p.unlock_at,p.id LIMIT 100",
                        Map.of("now", LocalDateTime.now(clock)),
                        Long.class);
        for (long id : ids)
            transaction.executeWithoutResult(status -> {
                var users =
                        jdbc.queryForList(
                                "SELECT p.user_id FROM post p JOIN `user` u ON u.id=p.user_id WHERE"
                                    + " p.id=:id AND p.status='PUBLISHED' AND p.unlock_at<=:now AND"
                                    + " u.status='ACTIVE' FOR UPDATE",
                                Map.of("id", id, "now", LocalDateTime.now(clock)),
                                Long.class);
                if (users.isEmpty()
                        || !jdbc.queryForList(
                                        "SELECT post_id FROM capsule_notification WHERE post_id=:id"
                                            + " FOR UPDATE",
                                        Map.of("id", id),
                                        Long.class)
                                .isEmpty()) return;
                jdbc.update(
                        "INSERT INTO capsule_notification(post_id) VALUES(:id)", Map.of("id", id));
                notifications.send(
                        new NotificationCommand(
                                users.get(0),
                                null,
                                NotificationType.CAPSULE_UNLOCKED,
                                "CAPSULE",
                                id,
                                "你的时光胶囊已开启，来看看当时的回忆吧。"));
            });
    }
}
