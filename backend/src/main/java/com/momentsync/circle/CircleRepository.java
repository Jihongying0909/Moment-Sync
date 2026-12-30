package com.momentsync.circle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.AuthorResponse;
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
        var baseItems = jdbc.sql(SUMMARY + where + " ORDER BY c.created_at DESC,c.id DESC LIMIT :limit OFFSET :offset")
                .param("viewer", viewer).param("pattern", pattern)
                .param("limit", page.pageSize()).param("offset", page.offset())
                .query(CircleRepository::summary).list();
        var items = baseItems.stream().map(row -> enrich(row, viewer)).toList();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    Optional<CircleResponse> find(long circleId, long viewer) {
        return jdbc.sql(SUMMARY + CIRCLE_FROM + " AND c.id=:id")
                .param("viewer", viewer).param("id", circleId).query(CircleRepository::summary).optional()
                .map(row -> enrich(row, viewer));
    }

    private CircleResponse enrich(CircleResponse base, long viewer) {
        long cid = Long.parseLong(base.id());
        var now = PostVisibility.now();
        long postCount = jdbc.sql("SELECT COUNT(*) FROM post p WHERE p.circle_id=:cid AND " + PostVisibility.FOR_VIEWER)
                .param("cid", cid).param("viewer", viewer).param("now", now)
                .query(Long.class).single();
        List<AuthorResponse> memberAvatars = jdbc.sql("""
                SELECT u.id,u.nickname,u.avatar_url
                FROM circle_member m JOIN `user` u ON u.id=m.user_id
                WHERE m.circle_id=:cid AND u.status='ACTIVE'
                ORDER BY CASE m.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, m.user_id ASC
                LIMIT 5
                """).param("cid", cid)
                .query((rs, r) -> new AuthorResponse(rs.getString(1), rs.getString(2), rs.getString(3)))
                .list();
        List<String> recentPhotos = jdbc.sql("""
                SELECT pm.media_url
                FROM post p JOIN post_media pm ON pm.post_id=p.id AND pm.media_type='IMAGE'
                WHERE p.circle_id=:cid AND
                """ + PostVisibility.FOR_VIEWER + """
                ORDER BY p.created_at DESC, p.id DESC, pm.sort_order ASC, pm.id ASC
                LIMIT 3
                """).param("cid", cid).param("viewer", viewer).param("now", now)
                .query(String.class).list();
        return new CircleResponse(base.id(), base.name(), base.description(), base.category(), base.coverUrl(),
                base.ownerId(), base.ownerNickname(), base.status(), base.memberCount(), base.joined(),
                base.memberRole(), base.canManage(), postCount, memberAvatars, recentPhotos);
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
                INSERT INTO circle(name,description,category,cover_url,owner_id)
                VALUES (:name,:description,:category,:coverUrl,:ownerId)
                """).param("name", input.name()).param("description", input.description())
                .param("category", input.category()).param("coverUrl", input.coverUrl())
                .param("ownerId", ownerId).update(key, "id");
        return Objects.requireNonNull(key.getKey(), "数据库未返回圈子 ID").longValue();
    }

    void edit(long id, CircleInput input) {
        jdbc.sql("""
                UPDATE circle
                SET name=:name,description=:description,category=:category,
                    cover_url=COALESCE(:coverUrl,cover_url)
                WHERE id=:id
                """)
                .param("name", input.name()).param("description", input.description())
                .param("category", input.category()).param("coverUrl", input.coverUrl())
                .param("id", id).update();
    }

    void addMember(long id, long userId, String role) {
        jdbc.sql("INSERT INTO circle_member(circle_id,user_id,role) VALUES (:id,:userId,:role)")
                .param("id", id).param("userId", userId).param("role", role).update();
    }

    void removeMember(long id, long userId) {
        jdbc.sql("DELETE FROM circle_member WHERE circle_id=:id AND user_id=:userId")
                .param("id", id).param("userId", userId).update();
    }

    void archive(long id) {
        jdbc.sql("UPDATE circle SET status='OFFLINE' WHERE id=:id")
                .param("id", id).update();
    }

    private static CircleResponse summary(ResultSet rs, int row) throws SQLException {
        String role = rs.getString("member_role");
        return new CircleResponse(rs.getString("id"), rs.getString("name"),
                Objects.toString(rs.getString("description"), ""), rs.getString("category"),
                rs.getString("cover_url"), rs.getString("owner_id"), rs.getString("owner_nickname"),
                rs.getString("status"), rs.getLong("member_count"), role != null, role, CircleRole.canManage(role),
                0L, List.of(), List.of());
    }

    record CircleState(String status, long ownerId) {
        boolean active() {
            return "ACTIVE".equals(status);
        }
    }
}
