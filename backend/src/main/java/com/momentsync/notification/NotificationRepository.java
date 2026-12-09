package com.momentsync.notification;

import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;

import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class NotificationRepository {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final JdbcClient jdbc;

    NotificationRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    boolean active(long id) {
        return jdbc.sql("SELECT id FROM `user` WHERE id=:id AND status='ACTIVE' AND role IN ('USER','ADMIN')")
                .param("id", id).query(Long.class).optional().isPresent();
    }

    boolean actorExists(long id) {
        return jdbc.sql("SELECT id FROM `user` WHERE id=:id").param("id", id).query(Long.class).optional().isPresent();
    }

    void insert(NotificationCommand command) {
        jdbc.sql("""
                INSERT INTO notification(user_id,actor_id,type,target_type,target_id,content)
                VALUES (:user,:actor,:type,:targetType,:targetId,:content)
                """).param("user", command.userId()).param("actor", command.actorId(), java.sql.Types.BIGINT)
                .param("type", command.type().name()).param("targetType", command.targetType(), java.sql.Types.VARCHAR)
                .param("targetId", command.targetId(), java.sql.Types.BIGINT).param("content", command.content()).update();
    }

    long unread(long user) {
        return jdbc.sql("SELECT COUNT(*) FROM notification WHERE user_id=:user AND is_read=0")
                .param("user", user).query(Long.class).single();
    }

    List<Long> visibleUnreadIds(long user) {
        return jdbc.sql("SELECT id FROM notification WHERE user_id=:user AND is_read=0 ORDER BY id")
                .param("user", user).query(Long.class).list();
    }

    int markVisibleRead(long user, List<Long> ids) {
        return jdbc.sql("UPDATE notification SET is_read=1 WHERE user_id=:user AND id IN (:ids) AND is_read=0")
                .param("user", user).param("ids", ids).update();
    }

    PageResult<NotificationResponse> list(long user, NotificationCategory category, PageRequest page) {
        List<String> types = Arrays.stream(NotificationType.values()).filter(type -> category == null || category.includes(type))
                .map(Enum::name).toList();
        long total = jdbc.sql("SELECT COUNT(*) FROM notification WHERE user_id=:user AND type IN (:types)")
                .param("user", user).param("types", types).query(Long.class).single();
        var items = jdbc.sql("""
                SELECT n.*,u.nickname,u.avatar_url FROM notification n LEFT JOIN `user` u ON u.id=n.actor_id
                WHERE n.user_id=:user AND n.type IN (:types) ORDER BY n.created_at DESC,n.id DESC LIMIT :limit OFFSET :offset
                """).param("user", user).param("types", types).param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> {
                    var type = NotificationType.valueOf(rs.getString("type"));
                    AuthorResponse actor = rs.getString("actor_id") == null ? null
                            : new AuthorResponse(rs.getString("actor_id"), rs.getString("nickname"), rs.getString("avatar_url"));
                    return new NotificationResponse(rs.getString("id"), type, type.category(), actor, rs.getString("target_type"),
                            rs.getString("target_id"), rs.getString("content"), rs.getBoolean("is_read"),
                            rs.getTimestamp("created_at").toLocalDateTime().format(TIME));
                }).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }
}
