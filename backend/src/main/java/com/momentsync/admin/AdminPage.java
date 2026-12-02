package com.momentsync.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

final class AdminPage {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final StringBuilder scope;
    private final Map<String, Object> parameters = new HashMap<>();

    AdminPage(String fromWithWhere) {
        scope = new StringBuilder(fromWithWhere);
    }

    AdminPage filter(String name, Object value, String predicate) {
        if (value != null) {
            scope.append(" AND ").append(predicate);
            parameters.put(name, value);
        }
        return this;
    }

    AdminPage bind(String name, Object value) {
        parameters.put(name, value);
        return this;
    }

    <T> PageResult<T> read(JdbcClient jdbc, String columns, String order, PageRequest page, RowMapper<T> mapper) {
        long total = jdbc.sql("SELECT COUNT(*) " + scope).params(parameters).query(Long.class).single();
        var items = jdbc.sql("SELECT " + columns + " " + scope + " ORDER BY " + order + " LIMIT :limit OFFSET :offset")
                .params(parameters).param("limit", page.pageSize()).param("offset", page.offset()).query(mapper).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    static String dateTime(ResultSet rs, String column) throws SQLException {
        return rs.getTimestamp(column).toLocalDateTime().format(TIME);
    }
}
