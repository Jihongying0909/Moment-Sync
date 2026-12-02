package com.momentsync.admin;

import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminComments {
    private final JdbcClient jdbc;

    AdminComments(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    PageResult<Row> list(String keyword, Long postId, Long authorId, PageRequest page) {
        return new AdminPage("""
                FROM comment c JOIN post p ON p.id=c.post_id JOIN `user` u ON u.id=c.user_id
                WHERE c.status='PUBLISHED' AND p.status IN ('PUBLISHED','OFFLINE')
                """)
                .filter("postId", postId, "c.post_id=:postId")
                .filter("authorId", authorId, "c.user_id=:authorId")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword),
                        "(c.content LIKE :keyword ESCAPE '!' OR u.nickname LIKE :keyword ESCAPE '!'"
                                + " OR p.title LIKE :keyword ESCAPE '!')")
                .read(jdbc, "c.id,c.post_id,p.title,c.parent_id,c.content,c.user_id,u.nickname,u.avatar_url,c.created_at",
                        "c.created_at DESC,c.id DESC", page, (rs, row) -> new Row(rs.getString("id"),
                                rs.getString("post_id"), rs.getString("title"), rs.getString("parent_id"),
                                rs.getString("content"), new AuthorResponse(rs.getString("user_id"),
                                rs.getString("nickname"), rs.getString("avatar_url")), AdminPage.dateTime(rs, "created_at")));
    }

    record Row(String id, String postId, String postTitle, String parentId, String content,
               AuthorResponse author, String createdAt) {}
}
