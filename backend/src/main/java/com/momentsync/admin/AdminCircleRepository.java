package com.momentsync.admin;

import java.util.Optional;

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
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword), "c.name LIKE :keyword ESCAPE '!'")
                .read(jdbc, """
                        c.id,c.name,c.description,c.category,c.status,u.nickname,
                        (SELECT COUNT(*) FROM circle_member m WHERE m.circle_id=c.id) AS member_count
                        """, "c.created_at DESC,c.id DESC", page, (rs, row) -> new Row(rs.getString("id"),
                        rs.getString("name"), rs.getString("description"), rs.getString("category"),
                        rs.getString("status"), rs.getString("nickname"), rs.getLong("member_count")));
    }

    Optional<String> lockStatus(long id) {
        return jdbc.sql("SELECT status FROM circle WHERE id=:id FOR UPDATE")
                .param("id", id).query(String.class).optional();
    }

    void updateStatus(long id, String status) {
        jdbc.sql("UPDATE circle SET status=:status WHERE id=:id").param("status", status).param("id", id).update();
    }

    record Row(String id, String name, String description, String category, String status,
               String ownerNickname, long memberCount) {}
}
