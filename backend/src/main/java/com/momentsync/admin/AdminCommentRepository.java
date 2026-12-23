package com.momentsync.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.comment.CommentImageJson;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class AdminCommentRepository {
    private final JdbcClient jdbc;
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper json;

    AdminCommentRepository(JdbcClient jdbc, JdbcTemplate jdbcTemplate, ObjectMapper json) {
        this.jdbc = jdbc;
        this.jdbcTemplate = jdbcTemplate;
        this.json = json;
    }

    PageResult<Row> list(String keyword, Long postId, Long authorId, PageRequest page) {
        boolean images = hasImageColumn();
        String columns = "c.id,c.post_id,p.title,c.parent_id,c.content,c.user_id,u.nickname,u.avatar_url,c.created_at"
                + (images ? ",c.image_urls" : "");
        return new AdminPage("""
                FROM comment c JOIN post p ON p.id=c.post_id JOIN `user` u ON u.id=c.user_id
                WHERE c.status='PUBLISHED' AND p.status IN ('PUBLISHED','OFFLINE')
                """)
                .filter("postId", postId, "c.post_id=:postId")
                .filter("authorId", authorId, "c.user_id=:authorId")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword),
                        "(c.content LIKE :keyword ESCAPE '!' OR u.nickname LIKE :keyword ESCAPE '!'"
                                + " OR p.title LIKE :keyword ESCAPE '!')")
                .read(jdbc, columns, "c.created_at DESC,c.id DESC", page, (rs, row) -> new Row(rs.getString("id"),
                                rs.getString("post_id"), rs.getString("title"), rs.getString("parent_id"),
                                rs.getString("content"), new AuthorResponse(rs.getString("user_id"),
                                rs.getString("nickname"), rs.getString("avatar_url")), AdminPage.dateTime(rs, "created_at"),
                                images ? CommentImageJson.parse(rs.getString("image_urls"), json) : List.of()));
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

    record Row(String id, String postId, String postTitle, String parentId, String content,
               AuthorResponse author, String createdAt, List<String> imageUrls) {
        Row withImageUrls(List<String> imageUrls) {
            return new Row(id, postId, postTitle, parentId, content, author, createdAt, imageUrls);
        }
    }
}
