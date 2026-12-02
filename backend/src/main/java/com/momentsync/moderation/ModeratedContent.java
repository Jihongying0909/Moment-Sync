package com.momentsync.moderation;

import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY)
public class ModeratedContent {
    private final JdbcClient jdbc;

    ModeratedContent(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<String> lockPost(long id) {
        return jdbc.sql("SELECT status FROM post WHERE id=:id FOR UPDATE").param("id", id)
                .query(String.class).optional();
    }

    public void updatePostStatus(long id, String status) {
        jdbc.sql("UPDATE post SET status=:status WHERE id=:id").param("status", status).param("id", id).update();
    }

    public Optional<String> lockComment(long id) {
        var postId = jdbc.sql("SELECT post_id FROM comment WHERE id=:id").param("id", id)
                .query(Long.class).optional();
        return postId.flatMap(this::lockPost).flatMap(status -> lockCommentAfterPost(id));
    }

    Optional<String> lockCommentAfterPost(long id) {
        return jdbc.sql("SELECT status FROM comment WHERE id=:id FOR UPDATE").param("id", id)
                .query(String.class).optional();
    }

    public void deleteComment(long id) {
        jdbc.sql("UPDATE comment SET status='DELETED' WHERE id=:id").param("id", id).update();
    }
}
