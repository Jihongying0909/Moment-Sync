package com.momentsync.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminTopics {
    private static final String VISIBLE_POSTS =
            " FROM post_tag pt JOIN post p ON p.id=pt.post_id WHERE pt.tag_id=t.id AND " + PostVisibility.PUBLIC;
    private static final String SUMMARY = "t.id,t.name,t.description,t.status,"
            + "(SELECT COUNT(*) " + VISIBLE_POSTS + ") AS post_count,"
            + "(SELECT COUNT(DISTINCT p.user_id) " + VISIBLE_POSTS + ") AS participant_count";
    private final JdbcClient jdbc;

    private final AdminAudit audit;

    AdminTopics(JdbcClient jdbc, AdminAudit audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<Row> list(String keyword, String status, PageRequest page) {
        return new AdminPage("FROM tag t WHERE 1=1")
                .filter("status", status, "t.status=:status")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword), "t.name LIKE :keyword ESCAPE '!'")
                .bind("now", PostVisibility.now())
                .read(jdbc, SUMMARY, "t.created_at DESC,t.id DESC", page, AdminTopics::row);
    }

    @Transactional
    Row create(AdminTopicInput input, long admin) {
        var key = new GeneratedKeyHolder();
        try {
            jdbc.sql("INSERT INTO tag(name,description) VALUES (:name,:description)")
                    .param("name", input.name()).param("description", input.description()).update(key, "id");
        } catch (DuplicateKeyException exception) {
            throw nameTaken();
        }
        long id = Objects.requireNonNull(key.getKey()).longValue();
        audit.record(admin, "TOPIC_CREATE", "TOPIC", id, "创建话题");
        return find(id);
    }

    @Transactional
    Row edit(long id, AdminTopicInput input, long admin) {
        var previous = lock(id);
        if (!previous.name().equals(input.name()) || !Objects.equals(previous.description(), input.description())) {
            try {
                jdbc.sql("UPDATE tag SET name=:name,description=:description WHERE id=:id")
                        .param("name", input.name()).param("description", input.description()).param("id", id).update();
            } catch (DuplicateKeyException exception) {
                throw nameTaken();
            }
            audit.record(admin, "TOPIC_UPDATE", "TOPIC", id, "修改话题");
        }
        return find(id);
    }

    private State lock(long id) {
        return jdbc.sql("SELECT name,description,status FROM tag WHERE id=:id FOR UPDATE")
                .param("id", id).query((rs, row) -> new State(rs.getString("name"), rs.getString("description"),
                        rs.getString("status"))).optional().orElseThrow(() -> new ApiException(404, 40401, "话题不存在"));
    }

    private record State(String name, String description, String status) {}

    private Row find(long id) {
        return jdbc.sql("SELECT " + SUMMARY + " FROM tag t WHERE t.id=:id")
                .param("now", PostVisibility.now()).param("id", id).query(AdminTopics::row).single();
    }

    private static ApiException nameTaken() {
        return new ApiException(409, 40901, "话题名称已存在");
    }

    private static Row row(ResultSet rs, int index) throws SQLException {
        return new Row(rs.getString("id"), rs.getString("name"), rs.getString("description"), rs.getString("status"),
                rs.getLong("post_count"), rs.getLong("participant_count"));
    }

    record Row(String id, String name, String description, String status, long postCount, long participantCount) {}
}
