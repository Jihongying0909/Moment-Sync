package com.momentsync.admin;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import com.momentsync.post.PostVisibility;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminDashboard {
    private static final String EFFECTIVE_POST = PostVisibility.PUBLISHED_UNLOCKED
            + " AND p.visibility IN ('PUBLIC','CONNECTIONS','PRIVATE') ";
    private static final String INTERACTIONS = """
            (SELECT post_id,user_id,created_at FROM comment WHERE status='PUBLISHED'
             UNION ALL
             SELECT post_id,user_id,created_at FROM post_reaction WHERE reaction_type IN ('RESONATE','WARM','FUNNY','CHEER')) i
            JOIN post p ON p.id=i.post_id
            """;

    private final JdbcClient jdbc;
    private final AdminRepository admin;

    AdminDashboard(JdbcClient jdbc, AdminRepository admin) {
        this.jdbc = jdbc;
        this.admin = admin;
    }

    @Transactional(readOnly = true)
    Dashboard read() {
        LocalDateTime now = PostVisibility.now();
        var days = new Days(now.toLocalDate().minusDays(6), now.toLocalDate(), now);
        var totals = admin.statistics();
        var reports = jdbc.sql("SELECT status,COUNT(*) AS amount FROM content_report GROUP BY status")
                .query((rs, row) -> Map.entry(rs.getString("status"), rs.getLong("amount")))
                .list();
        long pending = bucket(reports, "PENDING");
        return new Dashboard(totals.userCount(), activeToday(days), totals.postCount(), pending, trend(days),
                media(now), topics(days), circles(days), moods(now), List.of(new Bucket("待处理", pending),
                new Bucket("已处理", bucket(reports, "RESOLVED")), new Bucket("已驳回", bucket(reports, "REJECTED"))));
    }

    private long activeToday(Days days) {
        return jdbc.sql("""
                SELECT COUNT(DISTINCT activity.user_id) FROM (
                    SELECT p.user_id FROM post p WHERE %s AND p.created_at>=:today AND p.created_at<:end
                    UNION ALL
                    SELECT i.user_id FROM %s WHERE %s AND i.created_at>=:today AND i.created_at<:end
                ) activity JOIN `user` u ON u.id=activity.user_id AND u.role='USER' AND u.status IN ('ACTIVE','DISABLED')
                """.formatted(EFFECTIVE_POST, INTERACTIONS, EFFECTIVE_POST))
                .param("now", days.now()).param("today", days.today().atStartOfDay())
                .param("end", days.end()).query(Long.class).single();
    }

    private List<TrendDay> trend(Days days) {
        var posts = countsByDay("p.created_at", "post p", days);
        var interactions = countsByDay("i.created_at", INTERACTIONS, days);
        var trend = new ArrayList<TrendDay>(7);
        for (LocalDate date = days.first(); !date.isAfter(days.today()); date = date.plusDays(1)) {
            trend.add(new TrendDay(date.toString(), bucket(posts, date), bucket(interactions, date)));
        }
        return trend;
    }

    private List<Map.Entry<LocalDate, Long>> countsByDay(String time, String from, Days days) {
        String date = "CAST(" + time + " AS DATE)";
        return withinDays("SELECT " + date + " AS activity_day,COUNT(*) AS amount FROM " + from
                + " WHERE " + EFFECTIVE_POST + " AND " + time + ">=:start AND " + time + "<:end GROUP BY " + date, days)
                .query((rs, row) -> Map.entry(rs.getObject("activity_day", LocalDate.class), rs.getLong("amount"))).list();
    }

    private List<Bucket> media(LocalDateTime now) {
        var media = jdbc.sql("SELECT media_type,COUNT(*) AS amount FROM (SELECT " + AdminPostData.MEDIA_TYPE
                        + " AS media_type FROM post p WHERE " + EFFECTIVE_POST + ") classified GROUP BY media_type")
                .param("now", now).query((rs, row) -> Map.entry(rs.getString("media_type"), rs.getLong("amount"))).list();
        return List.of(new Bucket("纯文字", bucket(media, "TEXT")), new Bucket("图文", bucket(media, "IMAGE")),
                new Bucket("视频", bucket(media, "VIDEO")));
    }

    private List<Bucket> topics(Days days) {
        return buckets(withinDays("""
                SELECT t.name,COUNT(*) AS amount FROM post p
                JOIN post_tag pt ON pt.post_id=p.id JOIN tag t ON t.id=pt.tag_id AND t.status='ACTIVE'
                WHERE %s AND p.created_at>=:start AND p.created_at<:end
                GROUP BY t.id,t.name ORDER BY amount DESC,t.id ASC LIMIT 10
                """.formatted(EFFECTIVE_POST), days));
    }

    private List<Bucket> circles(Days days) {
        return buckets(withinDays("""
                SELECT c.name,COUNT(*) AS amount FROM %s JOIN circle c ON c.id=p.circle_id AND c.status='ACTIVE'
                WHERE %s AND i.created_at>=:start AND i.created_at<:end
                GROUP BY c.id,c.name ORDER BY amount DESC,c.id ASC LIMIT 10
                """.formatted(INTERACTIONS, EFFECTIVE_POST), days));
    }

    private List<Bucket> moods(LocalDateTime now) {
        return buckets(jdbc.sql("""
                SELECT p.mood AS name,COUNT(*) AS amount FROM post p WHERE
                """ + EFFECTIVE_POST + " AND p.mood IS NOT NULL AND TRIM(p.mood)<>''"
                + " GROUP BY p.mood ORDER BY amount DESC,p.mood ASC").param("now", now));
    }

    private JdbcClient.StatementSpec withinDays(String sql, Days days) {
        return jdbc.sql(sql).param("now", days.now()).param("start", days.first().atStartOfDay())
                .param("end", days.end());
    }

    private static List<Bucket> buckets(JdbcClient.StatementSpec statement) {
        return statement.query((rs, row) -> new Bucket(rs.getString("name"), rs.getLong("amount"))).list();
    }

    private static <T> long bucket(List<Map.Entry<T, Long>> counts, T key) {
        return counts.stream().filter(entry -> entry.getKey().equals(key)).mapToLong(Map.Entry::getValue)
                .findFirst().orElse(0);
    }

    private record Days(LocalDate first, LocalDate today, LocalDateTime now) {
        LocalDateTime end() {
            return today.plusDays(1).atStartOfDay();
        }
    }

    record Dashboard(long userCount, long activeToday, long postCount, long pendingReportCount, List<TrendDay> trend,
                     List<Bucket> mediaDistribution, List<Bucket> popularTopics, List<Bucket> activeCircles,
                     List<Bucket> moodDistribution, List<Bucket> reportStats) {}

    record TrendDay(String date, long posts, long interactions) {}
    record Bucket(String name, long value) {}
}
