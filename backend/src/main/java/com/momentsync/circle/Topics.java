package com.momentsync.circle;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.AuthorResponse;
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
        List<Summary> base = jdbc.sql(SUMMARY + " AND t.name LIKE :pattern ESCAPE '!'" + GROUP_BY_TAG + """
                ORDER BY post_count DESC,t.id ASC LIMIT :limit OFFSET :offset
                """).param("now", PostVisibility.now()).param("pattern", pattern)
                .param("limit", page.pageSize()).param("offset", page.offset()).query(Topics::summary).list();
        List<Summary> topics = base.stream().map(this::enrich).toList();
        return new PageResult<>(topics, total, page.page(), page.pageSize());
    }

    Detail detail(long id, PageRequest page) {
        var now = PostVisibility.now();
        var topic = jdbc.sql(SUMMARY + " AND t.id=:id " + GROUP_BY_TAG)
                .param("now", now).param("id", id).query(Topics::summary).optional()
                .map(this::enrich)
                .orElseThrow(() -> new ApiException(404, 40401, "话题不存在或已停用"));
        var posts = jdbc.sql("""
                SELECT p.id,p.title,p.content,p.created_at,author.id AS author_id,author.nickname,author.avatar_url,
                       (SELECT pm.media_url FROM post_media pm WHERE pm.post_id=p.id AND pm.media_type='IMAGE' ORDER BY pm.sort_order,pm.id LIMIT 1) AS cover_url
                FROM post_tag pt JOIN post p ON p.id=pt.post_id JOIN `user` author ON author.id=p.user_id
                WHERE pt.tag_id=:id AND
                """ + PostVisibility.PUBLIC + """
                ORDER BY p.created_at DESC,p.id DESC LIMIT :limit OFFSET :offset
                """).param("id", id).param("now", now)
                .param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> new Post(rs.getString("id"), rs.getString("title"), rs.getString("content"),
                        CommunityPostRow.author(rs), CommunityPostRow.createdAt(rs), rs.getString("cover_url"))).list();
        return new Detail(topic, posts, topic.postCount(), page.page(), page.pageSize());
    }

    private Summary enrich(Summary base) {
        long tid = Long.parseLong(base.id());
        var now = PostVisibility.now();
        List<String> photos = jdbc.sql("""
                SELECT pm.media_url
                FROM post_tag pt
                JOIN post p ON p.id=pt.post_id
                JOIN post_media pm ON pm.post_id=p.id AND pm.media_type='IMAGE'
                WHERE pt.tag_id=:tid AND
                """ + PostVisibility.PUBLIC + """
                ORDER BY p.created_at DESC, p.id DESC, pm.sort_order ASC, pm.id ASC
                LIMIT 3
                """).param("tid", tid).param("now", now).query(String.class).list();
        List<AuthorResponse> rawAuthors = jdbc.sql("""
                SELECT u.id,u.nickname,u.avatar_url
                FROM post_tag pt
                JOIN post p ON p.id=pt.post_id
                JOIN `user` u ON u.id=p.user_id
                WHERE pt.tag_id=:tid AND
                """ + PostVisibility.PUBLIC + """
                ORDER BY p.created_at DESC, p.id DESC
                LIMIT 12
                """).param("tid", tid).param("now", now)
                .query((rs, r) -> new AuthorResponse(rs.getString(1), rs.getString(2), rs.getString(3)))
                .list();
        var seen = new LinkedHashSet<String>();
        var authors = new ArrayList<AuthorResponse>();
        for (AuthorResponse a : rawAuthors) {
            if (seen.add(a.id())) {
                authors.add(a);
                if (authors.size() >= 4) break;
            }
        }
        return new Summary(base.id(), base.name(), base.description(), base.postCount(),
                base.participantCount(), photos, List.copyOf(authors));
    }

    private static Summary summary(ResultSet rs, int row) throws SQLException {
        return new Summary(rs.getString("id"), rs.getString("name"), rs.getString("description"),
                rs.getLong("post_count"), rs.getLong("participant_count"), List.of(), List.of());
    }

    record Summary(String id, String name, String description, long postCount, long participantCount,
                   List<String> previewPhotos, List<AuthorResponse> recentAuthors) {}
    record Post(String id, String title, String content, AuthorResponse author, String createdAt, String coverUrl) {}
    record Detail(@JsonUnwrapped Summary topic, List<Post> posts, long total, int page, int pageSize) {}
}
