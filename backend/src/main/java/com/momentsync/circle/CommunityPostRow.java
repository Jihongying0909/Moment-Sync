package com.momentsync.circle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;

import com.momentsync.web.AuthorResponse;

final class CommunityPostRow {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private CommunityPostRow() {}

    static AuthorResponse author(ResultSet row) throws SQLException {
        return new AuthorResponse(row.getString("author_id"), row.getString("nickname"), row.getString("avatar_url"));
    }

    static String createdAt(ResultSet row) throws SQLException {
        return row.getTimestamp("created_at").toLocalDateTime().format(TIME);
    }
}
