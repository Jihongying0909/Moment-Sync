package com.momentsync.admin;

import java.sql.ResultSet;
import java.sql.SQLException;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.simple.JdbcClient;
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

    AdminTopics(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    PageResult<Row> list(String keyword, String status, PageRequest page) {
        return new AdminPage("FROM tag t WHERE 1=1")
                .filter("status", status, "t.status=:status")
                .filter("keyword", keyword.isEmpty() ? null : RequestValues.contains(keyword), "t.name LIKE :keyword ESCAPE '!'")
                .bind("now", PostVisibility.now())
                .read(jdbc, SUMMARY, "t.created_at DESC,t.id DESC", page, AdminTopics::row);
    }

    private static Row row(ResultSet rs, int index) throws SQLException {
        return new Row(rs.getString("id"), rs.getString("name"), rs.getString("description"), rs.getString("status"),
                rs.getLong("post_count"), rs.getLong("participant_count"));
    }

    record Row(String id, String name, String description, String status, long postCount, long participantCount) {}
}
