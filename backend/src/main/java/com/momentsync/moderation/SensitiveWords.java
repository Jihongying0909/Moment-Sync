package com.momentsync.moderation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
class SensitiveWords {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final JdbcClient jdbc;

    SensitiveWords(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    PageResult<Word> list(PageRequest page) {
        long total = jdbc.sql("SELECT COUNT(*) FROM sensitive_word WHERE status='ACTIVE'").query(Long.class).single();
        var items = jdbc.sql("""
                SELECT id,word,created_at FROM sensitive_word WHERE status='ACTIVE'
                ORDER BY created_at DESC,id DESC LIMIT :size OFFSET :offset
                """).param("size", page.pageSize()).param("offset", page.offset()).query(SensitiveWords::row).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    private static Word row(ResultSet rs, int row) throws SQLException {
        return new Word(rs.getString("id"), rs.getString("word"),
                rs.getTimestamp("created_at").toLocalDateTime().format(TIME));
    }

    record Word(String id, String word, String createdAt) {}
}
