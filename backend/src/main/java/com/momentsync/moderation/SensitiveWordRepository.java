package com.momentsync.moderation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class SensitiveWordRepository {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final JdbcClient jdbc;

    SensitiveWordRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<Word> list(PageRequest page) {
        long total = jdbc.sql("SELECT COUNT(*) FROM sensitive_word WHERE status='ACTIVE'").query(Long.class).single();
        var items = jdbc.sql("""
                SELECT id,word,created_at FROM sensitive_word WHERE status='ACTIVE'
                ORDER BY created_at DESC,id DESC LIMIT :size OFFSET :offset
                """).param("size", page.pageSize()).param("offset", page.offset()).query(SensitiveWordRepository::row).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    // Locking reads see the committed word list inside a content transaction with an older snapshot.
    List<String> readActiveWords() {
        return jdbc.sql("SELECT word FROM sensitive_word WHERE status='ACTIVE' FOR UPDATE").query(String.class).list();
    }

    Optional<State> lockByWord(String word) {
        return jdbc.sql("SELECT id,status FROM sensitive_word WHERE word=:word FOR UPDATE")
                .param("word", word).query(SensitiveWordRepository::state).optional();
    }

    Optional<State> lockById(long id) {
        return jdbc.sql("SELECT id,status FROM sensitive_word WHERE id=:id FOR UPDATE")
                .param("id", id).query(SensitiveWordRepository::state).optional();
    }

    long insert(String word, long admin) {
        var key = new GeneratedKeyHolder();
        jdbc.sql("INSERT INTO sensitive_word(word,created_by) VALUES (:word,:admin)")
                .param("word", word).param("admin", admin).update(key, "id");
        return Objects.requireNonNull(key.getKey()).longValue();
    }

    void updateStatus(long id, String status) {
        jdbc.sql("UPDATE sensitive_word SET status=:status WHERE id=:id")
                .param("id", id).param("status", status).update();
    }

    Word find(long id) {
        return jdbc.sql("SELECT id,word,created_at FROM sensitive_word WHERE id=:id")
                .param("id", id).query(SensitiveWordRepository::row).single();
    }

    private static State state(ResultSet rs, int row) throws SQLException {
        return new State(rs.getLong("id"), rs.getString("status"));
    }

    private static Word row(ResultSet rs, int row) throws SQLException {
        return new Word(rs.getString("id"), rs.getString("word"),
                rs.getTimestamp("created_at").toLocalDateTime().format(TIME));
    }

    record Word(String id, String word, String createdAt) {}
    record State(long id, String status) {}
}
