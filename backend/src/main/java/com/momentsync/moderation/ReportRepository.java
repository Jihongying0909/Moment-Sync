package com.momentsync.moderation;

import java.util.Objects;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class ReportRepository {
    private final JdbcClient jdbc;

    ReportRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    long postId(ReportTarget type, long targetId) {
        if (type == ReportTarget.POST) return targetId;
        return jdbc.sql("SELECT post_id FROM comment WHERE id=:id").param("id", targetId)
                .query(Long.class).optional().orElseThrow(ReportRepository::missing);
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

    void lockPost(long postId) {
        jdbc.sql("SELECT id FROM post WHERE id=:id FOR UPDATE").param("id", postId)
                .query(Long.class).optional().orElseThrow(ReportRepository::missing);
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

    static ApiException missing() {
        return new ApiException(404, 40401, "举报或举报对象不存在或不可见");
    }

    private record Location(Long circleId) {}
}
