package com.momentsync.admin;

import java.util.List;
import java.util.Optional;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class AdminCircleRepository {
    private final JdbcClient jdbc;

    AdminCircleRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<Row> list(String keyword, String status, PageRequest page) {
        return new AdminPage("FROM circle c JOIN `user` u ON u.id=c.owner_id WHERE 1=1")
                .filter("status", status, "c.status=:status")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword),
                        "(c.name LIKE :keyword ESCAPE '!' OR c.description LIKE :keyword ESCAPE '!' OR u.nickname LIKE :keyword ESCAPE '!')")
                .read(jdbc, """
                        c.id,c.name,c.description,c.category,c.cover_url,c.status,c.owner_id,u.nickname,c.created_at,
                        (SELECT COUNT(*) FROM circle_member m WHERE m.circle_id=c.id) AS member_count,
                        (SELECT COUNT(*) FROM post p WHERE p.circle_id=c.id AND p.status IN ('PUBLISHED','OFFLINE')) AS post_count
                        """, "c.created_at DESC,c.id DESC", page, (rs, row) -> new Row(rs.getString("id"),
                        rs.getString("name"), rs.getString("description"), rs.getString("category"),
                        rs.getString("cover_url"), rs.getString("status"), rs.getString("owner_id"),
                        rs.getString("nickname"), rs.getLong("member_count"), rs.getLong("post_count"),
                        AdminPage.dateTime(rs, "created_at")));
    }

    Detail detail(long id) {
        Row base = jdbc.sql("""
                        SELECT c.id,c.name,c.description,c.category,c.cover_url,c.status,c.owner_id,u.nickname,c.created_at,
                               (SELECT COUNT(*) FROM circle_member m WHERE m.circle_id=c.id) AS member_count,
                               (SELECT COUNT(*) FROM post p WHERE p.circle_id=c.id AND p.status IN ('PUBLISHED','OFFLINE')) AS post_count
                        FROM circle c JOIN `user` u ON u.id=c.owner_id
                        WHERE c.id=:id
                        """)
                .param("id", id)
                .query((rs, row) -> new Row(rs.getString("id"), rs.getString("name"), rs.getString("description"),
                        rs.getString("category"), rs.getString("cover_url"), rs.getString("status"),
                        rs.getString("owner_id"), rs.getString("nickname"), rs.getLong("member_count"),
                        rs.getLong("post_count"), AdminPage.dateTime(rs, "created_at")))
                .optional()
                .orElseThrow(() -> new ApiException(404, 40401, "圈子不存在"));

        List<MemberItem> members = jdbc.sql("""
                        SELECT m.user_id, u.nickname, u.avatar_url, m.role, m.joined_at
                        FROM circle_member m JOIN `user` u ON u.id = m.user_id
                        WHERE m.circle_id = :id
                        ORDER BY CASE m.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, m.joined_at ASC
                        LIMIT 30
                        """)
                .param("id", id)
                .query((rs, row) -> new MemberItem(rs.getString("user_id"), rs.getString("nickname"),
                        rs.getString("avatar_url"), rs.getString("role"), AdminPage.dateTime(rs, "joined_at")))
                .list();

        List<PostItem> posts = jdbc.sql("""
                        SELECT p.id, p.title, p.visibility, p.status, p.circle_pinned, p.user_id, u.nickname, p.created_at,
                               (SELECT pm.media_url FROM post_media pm WHERE pm.post_id = p.id AND pm.media_type = 'IMAGE'
                                ORDER BY pm.sort_order, pm.id LIMIT 1) AS image_url
                        FROM post p JOIN `user` u ON u.id = p.user_id
                        WHERE p.circle_id = :id AND p.status IN ('PUBLISHED', 'OFFLINE')
                        ORDER BY p.circle_pinned DESC, p.created_at DESC, p.id DESC
                        LIMIT 20
                        """)
                .param("id", id)
                .query((rs, row) -> new PostItem(rs.getString("id"), rs.getString("title"), rs.getString("visibility"),
                        rs.getString("status"), rs.getBoolean("circle_pinned"), rs.getString("user_id"),
                        rs.getString("nickname"), rs.getString("image_url"), AdminPage.dateTime(rs, "created_at")))
                .list();

        return new Detail(base, members, posts);
    }

    Optional<String> lockStatus(long id) {
        return jdbc.sql("SELECT status FROM circle WHERE id=:id FOR UPDATE")
                .param("id", id).query(String.class).optional();
    }

    void updateStatus(long id, String status) {
        jdbc.sql("UPDATE circle SET status=:status WHERE id=:id").param("status", status).param("id", id).update();
    }

    record Row(String id, String name, String description, String category, String coverUrl, String status,
               String ownerId, String ownerNickname, long memberCount, long postCount, String createdAt) {}
    record MemberItem(String userId, String nickname, String avatarUrl, String role, String joinedAt) {}
    record PostItem(String id, String title, String visibility, String status, boolean pinned,
                    String authorId, String authorNickname, String imageUrl, String createdAt) {}
    record Detail(Row circle, List<MemberItem> members, List<PostItem> posts) {}
}
