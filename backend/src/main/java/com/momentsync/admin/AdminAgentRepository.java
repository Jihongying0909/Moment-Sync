package com.momentsync.admin;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import com.momentsync.web.DatabaseReads;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class AdminAgentRepository {
    private final JdbcClient jdbc;

    AdminAgentRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Stats stats(LocalDateTime now) {
        return DatabaseReads.read(() -> {
            LocalDate today = now.toLocalDate();
            long todayPosts = jdbc.sql("""
                    SELECT COUNT(*) FROM post
                    WHERE status='PUBLISHED' AND created_at>=:start AND created_at<:end
                    """).param("start", today.atStartOfDay()).param("end", today.plusDays(1).atStartOfDay())
                    .query(Long.class).single();
            long pendingReports = jdbc.sql("SELECT COUNT(*) FROM content_report WHERE status='PENDING'")
                    .query(Long.class).single();
            List<ActiveSpot> activeSpots = jdbc.sql("""
                    SELECT s.id,s.name,COUNT(*) AS amount FROM post p
                    JOIN scenery_spot s ON s.id=p.scenery_spot_id
                    WHERE p.status='PUBLISHED' AND p.scenery_spot_id IS NOT NULL
                      AND p.created_at>=:start AND p.created_at<:end
                    GROUP BY s.id,s.name ORDER BY amount DESC,s.id ASC LIMIT 3
                    """).param("start", today.minusDays(6).atStartOfDay())
                    .param("end", today.plusDays(1).atStartOfDay())
                    .query((rs, row) -> new ActiveSpot(Long.toString(rs.getLong("id")), rs.getString("name"),
                            rs.getLong("amount"))).list();
            return new Stats(todayPosts, pendingReports, activeSpots);
        });
    }

    List<ReportTypeCount> pendingReportTypes() {
        return DatabaseReads.read(() -> jdbc.sql("""
                SELECT target_type,COUNT(*) AS amount FROM content_report
                WHERE status='PENDING' GROUP BY target_type ORDER BY amount DESC,target_type ASC
                """).query((rs, row) -> new ReportTypeCount(rs.getString("target_type"),
                        rs.getLong("amount"))).list());
    }

    record Stats(long todayPosts, long pendingReports, List<ActiveSpot> activeSpots) {
    }

    record ActiveSpot(String id, String name, long postCount) {
    }

    record ReportTypeCount(String targetType, long count) {
    }
}
