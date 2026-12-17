package com.momentsync.comment;

import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class CommentRepository {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String COMMENT_WITH_AUTHOR =
            "SELECT c.*,u.nickname,u.avatar_url FROM comment c JOIN `user` u ON u.id=c.user_id";

    private final NamedParameterJdbcTemplate jdbc;
    private final com.fasterxml.jackson.databind.ObjectMapper json;
    private final com.momentsync.media.MediaAssets media;

    CommentRepository(NamedParameterJdbcTemplate jdbc, com.fasterxml.jackson.databind.ObjectMapper json, com.momentsync.media.MediaAssets media) {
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

    CommentResponse insert(long postId, long userId, String content, Long parentId, java.util.List<String> images) {
        var key = new GeneratedKeyHolder();
        var params = new MapSqlParameterSource("postId", postId)
                .addValue("userId", userId).addValue("content", content).addValue("parent",parentId).addValue("images",encode(images));
        jdbc.update("INSERT INTO comment(post_id,user_id,parent_id,content,image_urls,status) VALUES (:postId,:userId,:parent,:content,:images,'PUBLISHED')",
                params, key, new String[]{"id"});
        Number id = Objects.requireNonNull(key.getKey(), "数据库未返回评论 ID");
        return jdbc.queryForObject(COMMENT_WITH_AUTHOR + " WHERE c.id=:id",
                Map.of("id", id.longValue()), (rs, index) -> comment(rs,userId));
    }

    private String encode(java.util.List<String> images) { try { return json.writeValueAsString(images); } catch (com.fasterxml.jackson.core.JsonProcessingException e) {throw new IllegalStateException(e);} }

    private CommentResponse comment(ResultSet rs,long viewer) throws SQLException {
        var author = new AuthorResponse(rs.getString("user_id"), rs.getString("nickname"), rs.getString("avatar_url"));
        java.util.List<String> images = new java.util.ArrayList<>();
        String stored=rs.getString("image_urls");
        if(stored!=null)try { for(var node:json.readTree(stored))images.add(media.readUrl(node.asText(),viewer,"C",rs.getLong("id"))); }
        catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new SQLException("评论图片数据无效",e);}
        return new CommentResponse(rs.getString("id"), rs.getString("post_id"), author, rs.getString("content"),
                rs.getTimestamp("created_at").toLocalDateTime().format(TIME), rs.getString("parent_id"),images);
    }
}
