package com.momentsync.admin;

import java.util.Optional;

import com.momentsync.web.DatabaseReads;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class AdminReportAiRepository {
    private final JdbcClient jdbc;

    AdminReportAiRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<ReportContext> find(long reportId) {
        return DatabaseReads.read(() -> jdbc.sql("""
                SELECT r.id,r.target_type,r.status,r.reason_detail,
                       p.title AS target_title,
                       CASE WHEN r.target_type='POST' THEN p.content ELSE c.content END AS target_content
                FROM content_report r
                LEFT JOIN comment c ON r.target_type='COMMENT' AND c.id=r.target_id
                LEFT JOIN post p ON p.id=CASE WHEN r.target_type='POST' THEN r.target_id ELSE c.post_id END
                WHERE r.id=:id
                """).param("id", reportId).query((rs, row) -> new ReportContext(
                        Long.toString(rs.getLong("id")), rs.getString("target_type"), rs.getString("status"),
                        rs.getString("reason_detail"), rs.getString("target_title"),
                        rs.getString("target_content"))).optional());
    }

    record ReportContext(String id, String targetType, String status, String reason, String targetTitle,
                         String targetContent) {
    }
}
