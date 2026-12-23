package com.momentsync.moderation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.comment.CommentImageJson;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class ReportRepository {
    static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String TARGETS = """
            FROM content_report r JOIN `user` reporter ON reporter.id=r.reporter_id
            LEFT JOIN comment c ON r.target_type='COMMENT' AND c.id=r.target_id
            LEFT JOIN post p ON p.id=CASE WHEN r.target_type='POST' THEN r.target_id ELSE c.post_id END
            """;
    private final JdbcClient jdbc;
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper json;

    ReportRepository(JdbcClient jdbc, JdbcTemplate jdbcTemplate, ObjectMapper json) {
        this.jdbc = jdbc;
        this.jdbcTemplate = jdbcTemplate;
        this.json = json;
    }

    long postId(ReportTarget type, long targetId) {
        return findPostId(type, targetId).orElseThrow(ReportRepository::missing);
    }

    Optional<Long> findPostId(ReportTarget type, long targetId) {
        if (type == ReportTarget.POST) return Optional.of(targetId);
        return jdbc.sql("SELECT post_id FROM comment WHERE id=:id").param("id", targetId).query(Long.class).optional();
    }

    Long circleBeforePostLock(long postId) {
        Long circleId = jdbc.sql("SELECT circle_id FROM post WHERE id=:id").param("id", postId)
                .query((rs, row) -> new Location(rs.getObject("circle_id", Long.class)))
                .optional().orElseThrow(ReportRepository::missing).circleId();
        if (circleId != null) {
            jdbc.sql("SELECT id FROM circle WHERE id=:id FOR UPDATE").param("id", circleId)
                    .query(Long.class).optional();
        }
        return circleId;
    }

    Long readableCircle(ReportTarget type, long targetId, long postId, long viewer) {
        String from = type == ReportTarget.POST ? " FROM post p " : """
                FROM post p JOIN comment c ON c.post_id=p.id AND c.id=:targetId AND c.status='PUBLISHED'
                """;
        var query = jdbc.sql("SELECT p.circle_id" + from + " WHERE p.id=:postId AND " + PostVisibility.FOR_VIEWER
                + " FOR UPDATE").param("postId", postId).param("viewer", viewer).param("now", PostVisibility.now());
        if (type == ReportTarget.COMMENT) query.param("targetId", targetId);
        return query.query((rs, row) -> new Location(rs.getObject("circle_id", Long.class)))
                .optional().orElseThrow(ReportRepository::missing).circleId();
    }

    boolean pending(long reporter, ReportTarget type, long targetId) {
        return jdbc.sql("""
                SELECT id FROM content_report WHERE reporter_id=:reporter AND target_type=:type
                AND target_id=:targetId AND status='PENDING' LIMIT 1
                """).param("reporter", reporter).param("type", type.name()).param("targetId", targetId)
                .query(Long.class).optional().isPresent();
    }

    long insert(long reporter, ReportTarget type, long targetId, Long circle, String reason) {
        var key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO content_report (reporter_id,target_type,target_id,circle_id,reason_category,reason_detail)
                VALUES (:reporter,:type,:targetId,:circle,'OTHER',:reason)
                """).param("reporter", reporter).param("type", type.name()).param("targetId", targetId)
                .param("circle", circle).param("reason", reason).update(key, "id");
        return Objects.requireNonNull(key.getKey()).longValue();
    }

    PageResult<ReportRow> list(ReportFilter filter, Long circleId, Long viewer) {

        var parameters = new HashMap<String, Object>();
        String where = " WHERE 1=1 ";
        if (filter.status() != null) {
            where += " AND r.status=:status";
            parameters.put("status", filter.status());
        }
        if (filter.targetType() != null) {
            where += " AND r.target_type=:type";
            parameters.put("type", filter.targetType());
        }
        if (circleId != null) {
            where += " AND r.circle_id=:circleId AND p.circle_id=:circleId"
                    + " AND (r.target_type='POST' OR c.status='PUBLISHED') AND " + PostVisibility.FOR_VIEWER;
            parameters.put("circleId", circleId);
            parameters.put("viewer", viewer);
            parameters.put("now", PostVisibility.now());
        }
        var page = filter.page();
        boolean images = hasImageColumn();
        long total = jdbc.sql("SELECT COUNT(*) " + TARGETS + where).params(parameters).query(Long.class).single();
        var items = jdbc.sql("""
                SELECT r.*,reporter.nickname AS reporter_nickname,p.title AS target_title,
                       CASE WHEN r.target_type='POST' THEN p.content ELSE c.content END AS target_content
                """ + (images ? ",c.image_urls " : " ") + TARGETS + where
                        + " ORDER BY r.created_at DESC,r.id DESC LIMIT :limit OFFSET :offset")
                .params(parameters).param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> row(rs, circleId != null, images)).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    private ReportRow row(ResultSet rs, boolean circleOnly, boolean images) throws SQLException {
        List<String> imageUrls = List.of();
        if (images && "COMMENT".equals(rs.getString("target_type"))) {
            imageUrls = CommentImageJson.parse(rs.getString("image_urls"), json);
        }
        return new ReportRow(rs.getString("id"), circleOnly ? null : rs.getString("reporter_id"),
                circleOnly ? null : rs.getString("reporter_nickname"), rs.getString("target_type"),
                rs.getString("target_id"), rs.getString("circle_id"), rs.getString("target_title"),
                rs.getString("target_content"), imageUrls, rs.getString("reason_detail"), rs.getString("status"),
                rs.getString("handler_id"), rs.getString("handle_note"), time(rs, "handled_at"), time(rs, "created_at"));
    }

    private boolean hasImageColumn() {
        Boolean enabled = jdbcTemplate.query("SELECT * FROM comment WHERE 1=0", rs -> {
            var metadata = rs.getMetaData();
            for (int i = 1; i <= metadata.getColumnCount(); i++) {
                if ("image_urls".equalsIgnoreCase(metadata.getColumnLabel(i))) return true;
            }
            return false;
        });
        return Boolean.TRUE.equals(enabled);
    }

    private static String time(ResultSet rs, String column) throws SQLException {
        var timestamp = rs.getTimestamp(column);
        return timestamp == null ? null : timestamp.toLocalDateTime().format(TIME);
    }

    StoredReport report(long id, boolean lock) {
        return jdbc.sql("""
                SELECT id,reporter_id,target_type,target_id,circle_id,status FROM content_report WHERE id=:id
                """ + (lock ? " FOR UPDATE" : "")).param("id", id)
                .query((rs, row) -> new StoredReport(rs.getLong("id"), rs.getLong("reporter_id"),
                        ReportTarget.valueOf(rs.getString("target_type")), rs.getLong("target_id"),
                        rs.getObject("circle_id", Long.class), rs.getString("status")))
                .optional().orElseThrow(ReportRepository::missing);
    }

    void finish(StoredReport report, long handler, ReportAction action, String note, LocalDateTime time) {
        jdbc.sql("""
                UPDATE content_report SET status=:status,handler_id=:handler,handle_note=:note,handled_at=:time
                WHERE id=:id
                """).param("status", action.status).param("handler", handler).param("note", note)
                .param("time", time).param("id", report.id()).update();
    }

    boolean activeReporter(long id) {
        return jdbc.sql("SELECT id FROM `user` WHERE id=:id AND status='ACTIVE' AND role IN ('USER','ADMIN')")
                .param("id", id).query(Long.class).optional().isPresent();
    }

    record StoredReport(long id, long reporter, ReportTarget type, long targetId, Long circleId, String status) {}

    static ApiException missing() {
        return new ApiException(404, 40401, "举报或举报对象不存在或不可见");
    }

    private record Location(Long circleId) {}
}
