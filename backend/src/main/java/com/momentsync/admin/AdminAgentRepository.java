package com.momentsync.admin;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;

import com.momentsync.web.DatabaseReads;
import com.momentsync.web.RequestValues;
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

    List<ReportItem> listReports(String status, String targetType, int limit) {
        int safeLimit = clamp(limit, 1, 10, 10);
        String safeStatus = normalize(status, "PENDING", "RESOLVED", "REJECTED");
        String safeType = normalize(targetType, "POST", "COMMENT");
        return DatabaseReads.read(() -> {
            StringBuilder sql = new StringBuilder("""
                    SELECT r.id,r.target_type,r.target_id,r.reason_detail,r.status,r.created_at,
                           p.title AS target_title,
                           CASE WHEN r.target_type='POST' THEN p.content ELSE c.content END AS target_content
                    FROM content_report r
                    LEFT JOIN comment c ON r.target_type='COMMENT' AND c.id=r.target_id
                    LEFT JOIN post p ON p.id=CASE WHEN r.target_type='POST' THEN r.target_id ELSE c.post_id END
                    WHERE 1=1
                    """);
            if (!safeStatus.isEmpty()) sql.append(" AND r.status=:status");
            if (!safeType.isEmpty()) sql.append(" AND r.target_type=:targetType");
            sql.append(" ORDER BY r.created_at DESC,r.id DESC LIMIT ").append(safeLimit);
            var spec = jdbc.sql(sql.toString());
            if (!safeStatus.isEmpty()) spec = spec.param("status", safeStatus);
            if (!safeType.isEmpty()) spec = spec.param("targetType", safeType);
            return spec.query((rs, row) -> new ReportItem(
                    Long.toString(rs.getLong("id")),
                    rs.getString("target_type"),
                    Long.toString(rs.getLong("target_id")),
                    rs.getString("target_title"),
                    truncate(rs.getString("target_content"), 100),
                    truncate(rs.getString("reason_detail"), 100),
                    rs.getString("status"),
                    AdminPage.dateTime(rs, "created_at"))).list();
        });
    }

    List<PostItem> searchPosts(String keyword, String status, int limit) {
        int safeLimit = clamp(limit, 1, 10, 8);
        String safeKeyword = keyword == null ? "" : keyword.strip();
        String safeStatus = normalize(status, "PUBLISHED", "OFFLINE");
        return DatabaseReads.read(() -> {
            StringBuilder sql = new StringBuilder("""
                    SELECT p.id,p.title,p.content,p.status,p.visibility,p.mood,p.campus_location,p.created_at
                    FROM post p WHERE p.status IN ('PUBLISHED','OFFLINE')
                    """);
            if (!safeStatus.isEmpty()) sql.append(" AND p.status=:status");
            if (!safeKeyword.isEmpty()) {
                sql.append(" AND (p.title LIKE :kw ESCAPE '!' OR p.content LIKE :kw ESCAPE '!')");
            }
            sql.append(" ORDER BY p.created_at DESC,p.id DESC LIMIT ").append(safeLimit);
            var spec = jdbc.sql(sql.toString());
            if (!safeStatus.isEmpty()) spec = spec.param("status", safeStatus);
            if (!safeKeyword.isEmpty()) spec = spec.param("kw", RequestValues.contains(safeKeyword));
            return spec.query((rs, row) -> new PostItem(
                    Long.toString(rs.getLong("id")),
                    rs.getString("title"),
                    truncate(rs.getString("content"), 100),
                    rs.getString("status"),
                    rs.getString("visibility"),
                    rs.getString("mood"),
                    rs.getString("campus_location"),
                    AdminPage.dateTime(rs, "created_at"))).list();
        });
    }

    List<CommentItem> searchComments(String keyword, Long postId, int limit) {
        int safeLimit = clamp(limit, 1, 10, 8);
        String safeKeyword = keyword == null ? "" : keyword.strip();
        return DatabaseReads.read(() -> {
            StringBuilder sql = new StringBuilder("""
                    SELECT c.id,c.post_id,p.title AS post_title,c.content,c.created_at
                    FROM comment c JOIN post p ON p.id=c.post_id
                    WHERE c.status='PUBLISHED' AND p.status IN ('PUBLISHED','OFFLINE')
                    """);
            if (postId != null && postId > 0) sql.append(" AND c.post_id=:postId");
            if (!safeKeyword.isEmpty()) {
                sql.append(" AND (c.content LIKE :kw ESCAPE '!' OR p.title LIKE :kw ESCAPE '!')");
            }
            sql.append(" ORDER BY c.created_at DESC,c.id DESC LIMIT ").append(safeLimit);
            var spec = jdbc.sql(sql.toString());
            if (postId != null && postId > 0) spec = spec.param("postId", postId);
            if (!safeKeyword.isEmpty()) spec = spec.param("kw", RequestValues.contains(safeKeyword));
            return spec.query((rs, row) -> new CommentItem(
                    Long.toString(rs.getLong("id")),
                    Long.toString(rs.getLong("post_id")),
                    rs.getString("post_title"),
                    truncate(rs.getString("content"), 100),
                    AdminPage.dateTime(rs, "created_at"))).list();
        });
    }

    List<AuditItem> listAuditLogs(String action, int limit) {
        int safeLimit = clamp(limit, 1, 15, 10);
        String safeAction = action == null ? "" : action.strip().toUpperCase(Locale.ROOT);
        return DatabaseReads.read(() -> {
            StringBuilder sql = new StringBuilder("""
                    SELECT l.id,u.nickname,l.action,l.target_type,l.target_id,l.detail,l.created_at
                    FROM admin_audit_log l JOIN `user` u ON u.id=l.admin_id WHERE 1=1
                    """);
            if (!safeAction.isEmpty()) sql.append(" AND l.action=:action");
            sql.append(" ORDER BY l.created_at DESC,l.id DESC LIMIT ").append(safeLimit);
            var spec = jdbc.sql(sql.toString());
            if (!safeAction.isEmpty()) spec = spec.param("action", safeAction);
            return spec.query((rs, row) -> new AuditItem(
                    Long.toString(rs.getLong("id")),
                    rs.getString("nickname"),
                    rs.getString("action"),
                    rs.getString("target_type"),
                    rs.getString("target_id"),
                    truncate(rs.getString("detail"), 100),
                    AdminPage.dateTime(rs, "created_at"))).list();
        });
    }

    List<String> listActiveSensitiveWords(int limit) {
        int safeLimit = clamp(limit, 1, 50, 30);
        return DatabaseReads.read(() -> jdbc.sql(
                        "SELECT word FROM sensitive_word WHERE status='ACTIVE' ORDER BY id DESC LIMIT " + safeLimit)
                .query(String.class).list());
    }

    private static int clamp(int value, int min, int max, int fallback) {
        if (value <= 0) return fallback;
        return Math.max(min, Math.min(max, value));
    }

    private static String normalize(String raw, String... allowed) {
        if (raw == null || raw.isBlank()) return "";
        String upper = raw.strip().toUpperCase(Locale.ROOT);
        for (String item : allowed) {
            if (item.equals(upper)) return upper;
        }
        return "";
    }

    private static String truncate(String text, int maxCodePoints) {
        if (text == null) return "";
        String clean = text.strip();
        if (clean.codePointCount(0, clean.length()) <= maxCodePoints) return clean;
        return clean.substring(0, clean.offsetByCodePoints(0, maxCodePoints)) + "…";
    }

    record Stats(long todayPosts, long pendingReports, List<ActiveSpot> activeSpots) {}
    record ActiveSpot(String id, String name, long postCount) {}
    record ReportTypeCount(String targetType, long count) {}
    record ReportItem(String id, String targetType, String targetId, String targetTitle,
                      String targetExcerpt, String reason, String status, String createdAt) {}
    record PostItem(String id, String title, String excerpt, String status, String visibility,
                    String mood, String campusLocation, String createdAt) {}
    record CommentItem(String id, String postId, String postTitle, String content, String createdAt) {}
    record AuditItem(String id, String adminNickname, String action, String targetType,
                     String targetId, String description, String createdAt) {}
}
