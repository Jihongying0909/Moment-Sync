package com.momentsync.circle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class CircleRepository {
    private static final String CIRCLE_FROM = """
            FROM circle c
            JOIN `user` owner ON owner.id=c.owner_id
            LEFT JOIN circle_member viewer ON viewer.circle_id=c.id AND viewer.user_id=:viewer
            WHERE c.status='ACTIVE'
            """;
    private static final String SUMMARY = """
            SELECT c.id,c.name,c.description,c.category,c.cover_url,c.owner_id,c.status,
                   owner.nickname AS owner_nickname,viewer.role AS member_role,
                   (SELECT COUNT(*) FROM circle_member m WHERE m.circle_id=c.id) AS member_count
            """;

    private final JdbcClient jdbc;

    CircleRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<CircleResponse> list(long viewer, String pattern, Boolean joined, PageRequest page) {
        String where = CIRCLE_FROM + " AND c.name LIKE :pattern ESCAPE '!'";
        if (joined != null) {
            where += joined ? " AND viewer.user_id IS NOT NULL" : " AND viewer.user_id IS NULL";
        }
        var query = jdbc.sql("SELECT COUNT(*) " + where).param("viewer", viewer).param("pattern", pattern);
        long total = query.query(Long.class).single();
        var items = jdbc.sql(SUMMARY + where + " ORDER BY c.created_at DESC,c.id DESC LIMIT :limit OFFSET :offset")
                .param("viewer", viewer).param("pattern", pattern)
                .param("limit", page.pageSize()).param("offset", page.offset())
                .query(CircleRepository::summary).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    Optional<CircleResponse> find(long circleId, long viewer) {
        return jdbc.sql(SUMMARY + CIRCLE_FROM + " AND c.id=:id")
                .param("viewer", viewer).param("id", circleId).query(CircleRepository::summary).optional();
    }

    boolean isActive(long circleId) {
        return jdbc.sql("SELECT COUNT(*) FROM circle WHERE id=:id AND status='ACTIVE'")
                .param("id", circleId).query(Long.class).single() != 0;
    }

    Optional<String> activeMemberRole(long id, long userId) {
        return jdbc.sql("""
                SELECT m.role FROM circle_member m JOIN circle c ON c.id=m.circle_id
                WHERE c.id=:id AND m.user_id=:userId AND c.status='ACTIVE'
                """).param("id", id).param("userId", userId).query(String.class).optional();
    }

    Optional<CircleState> lock(long id) {
        return jdbc.sql("SELECT status,owner_id FROM circle WHERE id=:id FOR UPDATE").param("id", id)
                .query((rs, row) -> new CircleState(rs.getString("status"), rs.getLong("owner_id"))).optional();
    }

    Optional<String> lockMemberRole(long id, long userId) {
        return jdbc.sql("""
                SELECT role FROM circle_member WHERE circle_id=:id AND user_id=:userId FOR UPDATE
                """)
                .param("id", id).param("userId", userId).query(String.class).optional();
    }

    long create(long ownerId, CircleInput input) {
        var key = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO circle(name,description,category,owner_id)
                VALUES (:name,:description,:category,:ownerId)
                """).param("name", input.name()).param("description", input.description())
                .param("category", input.category()).param("ownerId", ownerId).update(key, "id");
        return Objects.requireNonNull(key.getKey(), "数据库未返回圈子 ID").longValue();
    }

    void edit(long id, CircleInput input) {
        jdbc.sql("UPDATE circle SET name=:name,description=:description,category=:category WHERE id=:id")
                .param("name", input.name()).param("description", input.description())
                .param("category", input.category()).param("id", id).update();
    }

    void addMember(long id, long userId, String role) {
        jdbc.sql("INSERT INTO circle_member(circle_id,user_id,role) VALUES (:id,:userId,:role)")
                .param("id", id).param("userId", userId).param("role", role).update();
    }

    void removeMember(long id, long userId) {
        jdbc.sql("DELETE FROM circle_member WHERE circle_id=:id AND user_id=:userId")
                .param("id", id).param("userId", userId).update();
    }

    private static CircleResponse summary(ResultSet rs, int row) throws SQLException {
        String role = rs.getString("member_role");
        return new CircleResponse(rs.getString("id"), rs.getString("name"),
                Objects.toString(rs.getString("description"), ""), rs.getString("category"),
                rs.getString("cover_url"), rs.getString("owner_id"), rs.getString("owner_nickname"),
                rs.getString("status"), rs.getLong("member_count"), role != null, role, CircleRole.canManage(role));
    }

    record CircleState(String status, long ownerId) {
        boolean active() {
            return "ACTIVE".equals(status);
        }
    }
}
