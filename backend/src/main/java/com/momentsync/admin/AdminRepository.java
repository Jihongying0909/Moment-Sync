package com.momentsync.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.momentsync.web.ApiException;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class AdminRepository {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String USER_SCOPE = "role = 'USER' AND status IN ('ACTIVE', 'DISABLED')";
    private static final String POST_SCOPE = "p.visibility IN ('PUBLIC', 'CONNECTIONS', 'PRIVATE')"
            + " AND p.status IN ('PUBLISHED', 'OFFLINE')";

    private final JdbcClient jdbc;

    AdminRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    PageResult<UserRow> users(String keyword, String status, PageRequest page) {
        Map<String, Object> filters = new HashMap<>();
        String from = " FROM `user` WHERE " + USER_SCOPE;
        if (!keyword.isEmpty()) {
            String literal = keyword.replace("!", "!!").replace("%", "!%").replace("_", "!_");
            filters.put("keyword", "%" + literal + "%");
            from += " AND (username LIKE :keyword ESCAPE '!' OR nickname LIKE :keyword ESCAPE '!')";
        }
        if (status != null) {
            filters.put("status", status);
            from += " AND status = :status";
        }
        long total = jdbc.sql("SELECT COUNT(*)" + from).params(filters).query(Long.class).single();
        var items = jdbc.sql("SELECT id, username, nickname, status, created_at" + from
                        + " ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset")
                .params(filters).param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> new UserRow(rs.getString("id"), rs.getString("username"),
                        rs.getString("nickname"), rs.getString("status"), createdAt(rs)))
                .list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    @Transactional(readOnly = true)
    PageResult<PostRow> posts(AdminPostQuery query) {
        return new AdminPage("""
                FROM post p JOIN `user` u ON u.id=p.user_id
                WHERE p.visibility IN ('PUBLIC','CONNECTIONS','PRIVATE') AND p.status IN ('PUBLISHED','OFFLINE')
                """)
                .filter("visibility", query.visibility(), "p.visibility=:visibility")
                .filter("status", query.status(), "p.status=:status")
                .filter("authorId", query.authorId(), "p.user_id=:authorId")
                .filter("circleId", query.circleId(), "p.circle_id=:circleId")
                .filter("mediaType", query.mediaType(), AdminPostData.MEDIA_TYPE + "=:mediaType")
                .filter("keyword", query.keyword().isEmpty() ? null : RequestValues.contains(query.keyword()),
                        "(p.title LIKE :keyword ESCAPE '!' OR p.content LIKE :keyword ESCAPE '!')")
                .filter("createdFrom", query.createdFrom(), "CAST(p.created_at AS DATE)>=:createdFrom")
                .filter("createdTo", query.createdTo(), "CAST(p.created_at AS DATE)<=:createdTo")
                .read(jdbc, "p.id,p.title,p.user_id,p.visibility,p.status,p.created_at,u.nickname,u.avatar_url",
                        "p.created_at DESC,p.id DESC", query.page(),
                        (rs, row) -> new PostRow(rs.getString("id"), rs.getString("title"), author(rs),
                                rs.getString("visibility"), rs.getString("status"), createdAt(rs)));
    }

    PostDetail post(long id) {
        return jdbc.sql("""
                        SELECT p.id, p.title, p.user_id, p.visibility, p.status, p.created_at, u.nickname, u.avatar_url,
                               p.content, p.mood, p.campus_location, t.id AS tag_id, t.name AS tag_name,
                               (SELECT m.media_url FROM post_media m WHERE m.post_id = p.id AND m.media_type = 'IMAGE'
                                ORDER BY m.sort_order, m.id LIMIT 1) AS image_url
                        FROM post p JOIN `user` u ON u.id = p.user_id
                        LEFT JOIN post_tag pt ON pt.post_id = p.id
                        LEFT JOIN tag t ON t.id = pt.tag_id
                        WHERE p.id = :id AND
                        """ + POST_SCOPE + " ORDER BY t.id")
                .param("id", id)
                .query(rs -> {
                    if (!rs.next()) {
                        throw postNotFound();
                    }
                    List<TagRow> tags = new ArrayList<>();
                    var detail = new PostDetail(rs.getString("id"), rs.getString("title"), author(rs),
                            rs.getString("visibility"), rs.getString("status"), createdAt(rs),
                            rs.getString("content"), rs.getString("image_url"), tags,
                            rs.getString("mood"), rs.getString("campus_location"));
                    do {
                        String tagId = rs.getString("tag_id");
                        if (tagId != null) {
                            tags.add(new TagRow(tagId, rs.getString("tag_name")));
                        }
                    } while (rs.next());
                    return detail;
                });
    }

    Statistics statistics() {
        return jdbc.sql("""
                        SELECT
                            (SELECT COUNT(*) FROM `user` WHERE %s) AS user_count,
                            (SELECT COUNT(*) FROM post p WHERE %s) AS post_count,
                            (SELECT COUNT(*) FROM comment c JOIN post p ON p.id = c.post_id
                             WHERE c.status <> 'DELETED' AND %s) AS comment_count
                        """.formatted(USER_SCOPE, POST_SCOPE, POST_SCOPE))
                .query((rs, row) -> new Statistics(rs.getLong("user_count"), rs.getLong("post_count"),
                        rs.getLong("comment_count")))
                .single();
    }

    Optional<String> lockOrdinaryUserStatus(long id) {
        return jdbc.sql("SELECT status FROM `user` WHERE id=:id AND role='USER' FOR UPDATE")
                .param("id", id).query(String.class).optional();
    }

    void updateUserStatus(long id, String status) {
        jdbc.sql("UPDATE `user` SET status=:status WHERE id=:id")
                .param("status", status).param("id", id).update();
    }

    private static ApiException postNotFound() {
        return new ApiException(404, 40401, "印记不存在或已不可见");
    }

    private static AuthorResponse author(ResultSet rs) throws SQLException {
        return new AuthorResponse(rs.getString("user_id"), rs.getString("nickname"), rs.getString("avatar_url"));
    }

    private static String createdAt(ResultSet rs) throws SQLException {
        return rs.getTimestamp("created_at").toLocalDateTime().format(TIME);
    }

    record UserRow(String id, String username, String nickname, String status, String createdAt) {}

    record PostRow(String id, String title, AuthorResponse author, String visibility, String status, String createdAt) {}

    record PostDetail(String id, String title, AuthorResponse author, String visibility, String status,
                      String createdAt, String content, String imageUrl, List<TagRow> tags, String mood,
                      String campusLocation) {
        PostDetail withImageUrl(String preview) {
            return new PostDetail(id, title, author, visibility, status, createdAt, content, preview, tags, mood, campusLocation);
        }
    }

    record TagRow(String id, String name) {}

    record Statistics(long userCount, long postCount, long commentCount) {}
}
