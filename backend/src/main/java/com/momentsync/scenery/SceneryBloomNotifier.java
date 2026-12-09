package com.momentsync.scenery;

import java.time.Clock;
import java.time.YearMonth;
import java.util.List;

import com.momentsync.notification.NotificationCommand;
import com.momentsync.notification.NotificationService;
import com.momentsync.notification.NotificationType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class SceneryBloomNotifier {
    private static final Logger LOG = LoggerFactory.getLogger(SceneryBloomNotifier.class);
    private final JdbcClient jdbc;
    private final Clock clock;
    private final NotificationService notifications;
    private final TransactionTemplate transaction;

    SceneryBloomNotifier(JdbcClient jdbc, Clock clock, NotificationService notifications,
                         PlatformTransactionManager manager) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.notifications = notifications;
        this.transaction = new TransactionTemplate(manager);
    }

    @Scheduled(cron = "${app.scenery.bloom-cron:0 0 * * * *}", zone = "Asia/Shanghai")
    public void notifyDue() {
        YearMonth period;
        do {
            period = YearMonth.now(clock);
            scan(period);
        } while (!period.equals(YearMonth.now(clock)));
    }

    private void scan(YearMonth period) {
        int month = period.getMonthValue();
        long cursor = 0;
        while (true) {
            List<Wish> wishes = nextBatch(cursor, month);
            if (wishes.isEmpty()) return;
            for (Wish wish : wishes) {
                if (!period.equals(YearMonth.now(clock))) return;
                cursor = wish.id();
                try {
                    if (wish.explicitMonth() || SceneryJson.months(wish.months()).contains(month)) {
                        transaction.executeWithoutResult(status -> remind(wish, period, status));
                    }
                } catch (RuntimeException error) {
                    LOG.warn("心愿 {} 提醒失败，下轮重试", wish.id(), error);
                }
            }
        }
    }

    private List<Wish> nextBatch(long cursor, int month) {
        return jdbc.sql("""
                SELECT w.id, w.user_id, w.spot_id, w.target_month, s.bloom_months_json
                FROM scenery_wish w JOIN scenery_spot s ON s.id=w.spot_id
                JOIN `user` u ON u.id=w.user_id
                WHERE w.id>:cursor AND w.notified=0 AND u.status='ACTIVE'
                    AND (w.target_month IS NULL OR w.target_month=:month)
                ORDER BY w.id LIMIT 200
                """).param("cursor", cursor).param("month", month)
                .query((rs, row) -> new Wish(rs.getLong("id"), rs.getLong("user_id"), rs.getLong("spot_id"),
                        rs.getObject("target_month") != null, rs.getString("bloom_months_json")))
                .list();
    }

    private void remind(Wish wish, YearMonth period, TransactionStatus status) {
        // Lock the spot before its wish, in the same order as an admin deletion.
        var spot = jdbc.sql("SELECT name,bloom_months_json FROM scenery_spot WHERE id=:id FOR UPDATE")
                .param("id", wish.spot()).query((rs, row) ->
                        new Spot(rs.getString("name"), rs.getString("bloom_months_json"))).optional();
        if (spot.isEmpty()) return;
        var current = spot.get();
        int month = period.getMonthValue();
        boolean inSeason = SceneryJson.months(current.months()).contains(month);
        int claimed = jdbc.sql("""
                UPDATE scenery_wish SET notified=1 WHERE id=:id AND user_id=:user AND spot_id=:spot AND notified=0
                  AND (target_month=:month OR (target_month IS NULL AND :seasonal=1))
                """).param("id", wish.id()).param("user", wish.user()).param("spot", wish.spot())
                .param("month", month).param("seasonal", inSeason ? 1 : 0).update();
        if (claimed == 0) return;
        // Either lock may have waited past midnight. Undo the claim before restarting from the first wish.
        if (!period.equals(YearMonth.now(clock))) {
            status.setRollbackOnly();
            return;
        }
        notifications.send(new NotificationCommand(wish.user(), null, NotificationType.SCENERY_BLOOM,
                "SCENERY_SPOT", wish.spot(), "你想去的「" + current.name() + "」到了计划观赏的月份。"));
    }

    private record Wish(long id, long user, long spot, boolean explicitMonth, String months) {}
    private record Spot(String name, String months) {}
}
