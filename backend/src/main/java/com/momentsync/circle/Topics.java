package com.momentsync.circle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(readOnly = true)
class Topics {
    private static final String SUMMARY = """
            SELECT t.id,t.name,t.description,COUNT(p.id) AS post_count,
                   COUNT(DISTINCT p.user_id) AS participant_count
            FROM tag t
            LEFT JOIN post_tag pt ON pt.tag_id=t.id
            LEFT JOIN post p ON p.id=pt.post_id AND
            """ + PostVisibility.PUBLIC + " WHERE t.status='ACTIVE' ";
    private static final String GROUP_BY_TAG = " GROUP BY t.id,t.name,t.description ";

    private final JdbcClient jdbc;

    Topics(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    PageResult<Summary> list(String pattern, PageRequest page) {
        long total = jdbc.sql("SELECT COUNT(*) FROM tag WHERE status='ACTIVE' AND name LIKE :pattern ESCAPE '!'")
                .param("pattern", pattern).query(Long.class).single();
        List<Summary> topics = jdbc.sql(SUMMARY + " AND t.name LIKE :pattern ESCAPE '!'" + GROUP_BY_TAG + """
                ORDER BY post_count DESC,t.id ASC LIMIT :limit OFFSET :offset
                """).param("now", PostVisibility.now()).param("pattern", pattern)
                .param("limit", page.pageSize()).param("offset", page.offset()).query(Topics::summary).list();
        return new PageResult<>(topics, total, page.page(), page.pageSize());
    }

    private static Summary summary(ResultSet rs, int row) throws SQLException {
        return new Summary(rs.getString("id"), rs.getString("name"), rs.getString("description"),
                rs.getLong("post_count"), rs.getLong("participant_count"));
    }

    record Summary(String id, String name, String description, long postCount, long participantCount) {}
}
