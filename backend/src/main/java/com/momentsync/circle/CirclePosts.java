package com.momentsync.circle;

import java.time.LocalDateTime;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class CirclePosts {
    private static final String READABLE_IN_CIRCLE = " WHERE p.circle_id=:circleId AND " + PostVisibility.FOR_VIEWER;

    private final JdbcClient jdbc;

    CirclePosts(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<CircleResponse.Post> list(long circleId, long viewer, PageRequest page) {
        var now = PostVisibility.now();
        long total = query("SELECT COUNT(*) FROM post p" + READABLE_IN_CIRCLE, circleId, viewer, now)
                .query(Long.class).single();
        var items = query("""
                SELECT p.id,p.title,p.content,p.created_at,p.circle_pinned,author.id AS author_id,author.nickname,author.avatar_url,
                       (SELECT pm.media_url FROM post_media pm WHERE pm.post_id=p.id AND pm.media_type='IMAGE' ORDER BY pm.sort_order,pm.id LIMIT 1) AS cover_url
                FROM post p JOIN `user` author ON author.id=p.user_id
                """ + READABLE_IN_CIRCLE + """
                ORDER BY p.circle_pinned DESC,p.created_at DESC,p.id DESC LIMIT :limit OFFSET :offset
                """, circleId, viewer, now)
                .param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> new CircleResponse.Post(rs.getString("id"), rs.getString("title"),
                        rs.getString("content"), CommunityPostRow.author(rs), CommunityPostRow.createdAt(rs),
                        rs.getBoolean("circle_pinned"), rs.getString("cover_url"))).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    void requireReadableForUpdate(long circleId, long postId, long viewer) {
        query("SELECT p.id FROM post p" + READABLE_IN_CIRCLE + " AND p.id=:postId FOR UPDATE",
                circleId, viewer, PostVisibility.now()).param("postId", postId)
                .query(Long.class).optional().orElseThrow(() -> new ApiException(404, 40401, "圈内印记不存在或不可见"));
    }

    void pin(long postId, boolean pinned) {
        jdbc.sql("UPDATE post SET circle_pinned=:pinned WHERE id=:id")
                .param("pinned", pinned).param("id", postId).update();
    }

    void remove(long postId) {
        jdbc.sql("UPDATE post SET circle_id=NULL,circle_pinned=0 WHERE id=:id")
                .param("id", postId).update();
    }

    private JdbcClient.StatementSpec query(String sql, long circleId, long viewer, LocalDateTime now) {
        return jdbc.sql(sql).param("circleId", circleId).param("viewer", viewer).param("now", now);
    }
}
