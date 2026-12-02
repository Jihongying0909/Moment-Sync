package com.momentsync.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class AdminTopicRepository {
    private static final String VISIBLE_POSTS =
            " FROM post_tag pt JOIN post p ON p.id=pt.post_id WHERE pt.tag_id=t.id AND " + PostVisibility.PUBLIC;
    private static final String SUMMARY = "t.id,t.name,t.description,t.status,"
            + "(SELECT COUNT(*) " + VISIBLE_POSTS + ") AS post_count,"
            + "(SELECT COUNT(DISTINCT p.user_id) " + VISIBLE_POSTS + ") AS participant_count";

    private final JdbcClient jdbc;

    AdminTopicRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<Row> list(String keyword, String status, PageRequest page) {
        return new AdminPage("FROM tag t WHERE 1=1")
                .filter("status", status, "t.status=:status")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword), "t.name LIKE :keyword ESCAPE '!'")
                .bind("now", PostVisibility.now())
                .read(jdbc, SUMMARY, "t.created_at DESC,t.id DESC", page, AdminTopicRepository::row);
    }

    long insert(AdminTopicInput input) {
        var key = new GeneratedKeyHolder();
        jdbc.sql("INSERT INTO tag(name,description) VALUES (:name,:description)")
                .param("name", input.name()).param("description", input.description()).update(key, "id");
        return Objects.requireNonNull(key.getKey()).longValue();
    }

    void edit(long id, AdminTopicInput input) {
        jdbc.sql("UPDATE tag SET name=:name,description=:description WHERE id=:id")
                .param("name", input.name()).param("description", input.description()).param("id", id).update();
    }

    void updateStatus(long id, String status) {
        jdbc.sql("UPDATE tag SET status=:status WHERE id=:id").param("status", status).param("id", id).update();
    }

    Optional<State> lock(long id) {
        return jdbc.sql("SELECT name,description,status FROM tag WHERE id=:id FOR UPDATE")
                .param("id", id).query((rs, row) -> new State(rs.getString("name"), rs.getString("description"),
                        rs.getString("status"))).optional();
    }

    Row find(long id) {
        return jdbc.sql("SELECT " + SUMMARY + " FROM tag t WHERE t.id=:id")
                .param("now", PostVisibility.now()).param("id", id).query(AdminTopicRepository::row).single();
    }

    private static Row row(ResultSet rs, int index) throws SQLException {
        return new Row(rs.getString("id"), rs.getString("name"), rs.getString("description"), rs.getString("status"),
                rs.getLong("post_count"), rs.getLong("participant_count"));
    }

    record State(String name, String description, String status) {}
    record Row(String id, String name, String description, String status, long postCount, long participantCount) {}
}
