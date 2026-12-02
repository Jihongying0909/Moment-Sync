package com.momentsync.moderation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;

import com.momentsync.admin.AdminAudit;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class SensitiveWords {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final JdbcClient jdbc;

    private final AdminAudit audit;
    private final ApplicationEventPublisher events;

    SensitiveWords(JdbcClient jdbc, AdminAudit audit, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.events = events;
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

    // A locking read sees the committed word list even inside a content transaction with an older snapshot.
    List<String> readActiveWords() {
        return jdbc.sql("SELECT word FROM sensitive_word WHERE status='ACTIVE' FOR UPDATE").query(String.class).list();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Word add(String word, long admin) {
        if (DatabaseContentPolicy.normalize(word).isEmpty()) throw ApiException.invalid("敏感词不能为空");
        var existing = jdbc.sql("SELECT id,status FROM sensitive_word WHERE word=:word FOR UPDATE")
                .param("word", word).query(SensitiveWords::state).optional();
        long id;
        if (existing.isPresent()) {
            var state = existing.get();
            if ("ACTIVE".equals(state.status())) throw duplicate();
            id = state.id();
            setStatus(id, "ACTIVE");
        } else {
            id = insert(word, admin);
        }
        audit.record(admin, "SENSITIVE_WORD_CREATE", "SENSITIVE_WORD", id,
                existing.isPresent() ? "恢复词条" : "新增词条");
        events.publishEvent(new Changed());
        return jdbc.sql("SELECT id,word,created_at FROM sensitive_word WHERE id=:id")
                .param("id", id).query(SensitiveWords::row).single();
    }

    private long insert(String word, long admin) {
        var key = new GeneratedKeyHolder();
        try {
            jdbc.sql("INSERT INTO sensitive_word(word,created_by) VALUES (:word,:admin)")
                    .param("word", word).param("admin", admin).update(key, "id");
        } catch (DuplicateKeyException exception) {
            throw duplicate();
        }
        return Objects.requireNonNull(key.getKey()).longValue();
    }

    private void setStatus(long id, String status) {
        jdbc.sql("UPDATE sensitive_word SET status=:status WHERE id=:id")
                .param("id", id).param("status", status).update();
    }

    private static State state(ResultSet rs, int row) throws SQLException {
        return new State(rs.getLong("id"), rs.getString("status"));
    }

    private static ApiException duplicate() {
        return new ApiException(409, 40901, "敏感词已存在");
    }

    record Changed() {}
    private record State(long id, String status) {}

    private static Word row(ResultSet rs, int row) throws SQLException {
        return new Word(rs.getString("id"), rs.getString("word"),
                rs.getTimestamp("created_at").toLocalDateTime().format(TIME));
    }

    record Word(String id, String word, String createdAt) {}
}
