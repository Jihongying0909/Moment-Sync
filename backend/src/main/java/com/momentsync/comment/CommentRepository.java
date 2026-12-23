package com.momentsync.comment;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.media.MediaAssets;
import com.momentsync.web.ApiException;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class CommentRepository {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    // 回复和父评论可能不在同一页。父评论失效后保留回复，但不再展示被回复者。
    private static final String COMMENT_WITH_AUTHOR = """
            SELECT c.*,u.nickname,u.avatar_url,pu.id AS reply_to_user_id,pu.nickname AS reply_to_name
            FROM comment c JOIN `user` u ON u.id=c.user_id
            LEFT JOIN comment pc ON pc.id=c.parent_id AND pc.post_id=c.post_id
                AND pc.parent_id IS NULL AND pc.status='PUBLISHED'
            LEFT JOIN `user` pu ON pu.id=pc.user_id
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    private final MediaAssets media;

    CommentRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper json, MediaAssets media) {
        this.jdbc = jdbc;
        this.json = json;
        this.media = media;
    }

    PageResult<CommentResponse> list(long postId, long viewer, PageRequest pagination) {
        var params = new MapSqlParameterSource("postId", postId)
                .addValue("limit", pagination.pageSize()).addValue("offset", pagination.offset());
        long total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM comment WHERE post_id=:postId AND status='PUBLISHED'", params, Long.class);
        var items = jdbc.query(COMMENT_WITH_AUTHOR
                        + " WHERE c.post_id=:postId AND c.status='PUBLISHED' ORDER BY c.created_at DESC,c.id DESC"
                        + " LIMIT :limit OFFSET :offset",
                params, (rs, index) -> comment(rs,viewer));
        return new PageResult<>(items, total, pagination.page(), pagination.pageSize());
    }

    // 旧库仍可读写文字评论。只在收到图片时检查迁移，避免静默丢图。
    void requireImageColumn() {
        Boolean enabled = jdbc.getJdbcTemplate().query(
                "SELECT * FROM comment WHERE 1=0", CommentRepository::hasImageColumn);
        if (!Boolean.TRUE.equals(enabled)) {
            throw ApiException.invalid("图片评论暂未启用，请先发送文字评论");
        }
    }

    private static boolean hasImageColumn(ResultSet rs) throws SQLException {
        var metadata = rs.getMetaData();
        for (int i = 1; i <= metadata.getColumnCount(); i++) {
            if ("image_urls".equalsIgnoreCase(metadata.getColumnLabel(i))) return true;
        }
        return false;
    }

    CommentResponse insert(long postId, long userId, String content, Long parentId, List<String> images) {
        var key = new GeneratedKeyHolder();
        var params = new MapSqlParameterSource("postId", postId)
                .addValue("userId", userId).addValue("content", content).addValue("parent", parentId);
        String sql = "INSERT INTO comment(post_id,user_id,parent_id,content,status)"
                + " VALUES (:postId,:userId,:parent,:content,'PUBLISHED')";
        if (!images.isEmpty()) {
            sql = "INSERT INTO comment(post_id,user_id,parent_id,content,image_urls,status)"
                    + " VALUES (:postId,:userId,:parent,:content,:images,'PUBLISHED')";
            try {
                params.addValue("images", json.writeValueAsString(images));
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("评论图片序列化失败", e);
            }
        }
        jdbc.update(sql, params, key, new String[]{"id"});
        Number id = Objects.requireNonNull(key.getKey(), "数据库未返回评论 ID");
        return jdbc.queryForObject(COMMENT_WITH_AUTHOR + " WHERE c.id=:id",
                Map.of("id", id.longValue()), (rs, index) -> comment(rs, userId));
    }

    private CommentResponse comment(ResultSet rs, long viewer) throws SQLException {
        var author = new AuthorResponse(rs.getString("user_id"), rs.getString("nickname"), rs.getString("avatar_url"));
        List<String> images = new ArrayList<>();
        String stored = hasImageColumn(rs) ? rs.getString("image_urls") : null;
        if (stored != null) {
            try {
                var sources = json.readTree(stored);
                if (!sources.isArray()) throw new SQLException("评论图片格式无效");
                for (var source : sources) {
                    images.add(media.readUrl(source.asText(), viewer, "C", rs.getLong("id")));
                }
            } catch (JsonProcessingException e) {
                throw new SQLException("评论图片数据无效", e);
            }
        }
        return new CommentResponse(rs.getString("id"), rs.getString("post_id"), author, rs.getString("content"),
                rs.getTimestamp("created_at").toLocalDateTime().format(TIME), rs.getString("parent_id"),
                rs.getString("reply_to_user_id"), rs.getString("reply_to_name"), images);
    }
}
