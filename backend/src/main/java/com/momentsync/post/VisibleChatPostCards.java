package com.momentsync.post;

import com.momentsync.chat.ChatPostCards;
import com.momentsync.chat.PostCardPreview;
import com.momentsync.web.AuthorResponse;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;

@Repository
class VisibleChatPostCards implements ChatPostCards {
    private final NamedParameterJdbcTemplate jdbc;
    private final com.momentsync.media.MediaAssets assets;

    VisibleChatPostCards(NamedParameterJdbcTemplate jdbc, com.momentsync.media.MediaAssets assets) {
        this.assets = assets;
        this.jdbc = jdbc;
    }

    @Override
    public Map<Long, PostCardPreview> resolve(long viewerId, Collection<Long> postIds) {
        if (postIds.isEmpty()) return Map.of();
        var parameters = Map.of("ids", postIds, "viewer", viewerId, "now", PostVisibility.now());
        Map<Long, PostCardPreview> cards = new HashMap<>();
        jdbc.query(
                """
                SELECT p.id, p.title, p.content, p.campus_location, p.mood, p.visibility,
                       p.user_id, u.nickname, u.avatar_url,
                       CASE WHEN p.visibility='PUBLIC' THEN (
                           SELECT m.media_url FROM post_media m
                           WHERE m.post_id=p.id AND m.media_type='IMAGE'
                           ORDER BY m.sort_order, m.id LIMIT 1
                       ) END AS image_url,
                       CASE WHEN p.visibility='PUBLIC' THEN (
                           SELECT COUNT(*) FROM post_media m
                           WHERE m.post_id=p.id AND m.media_type='IMAGE'
                       ) ELSE 0 END AS media_count
                FROM post p JOIN `user` u ON u.id=p.user_id
                WHERE p.id IN (:ids) AND
                """
                        + PostVisibility.FOR_VIEWER,
                parameters,
                row -> {
                    var author =
                            new AuthorResponse(
                                    row.getString("user_id"),
                                    row.getString("nickname"),
                                    row.getString("avatar_url"));
                    boolean isPublic = "PUBLIC".equals(row.getString("visibility"));
                    String rawContent = isPublic ? row.getString("content") : null;
                    String excerpt = null;
                    if (rawContent != null && !rawContent.isBlank()) {
                        String compact = rawContent.strip().replaceAll("\\s+", " ");
                        excerpt = compact.length() > 64 ? compact.substring(0, 64) + "…" : compact;
                    }
                    cards.put(
                            row.getLong("id"),
                            new PostCardPreview(
                                    row.getString("id"),
                                    row.getString("title"),
                                    row.getString("image_url") == null
                                            ? null
                                            : assets.readUrl(
                                                    row.getString("image_url"),
                                                    viewerId,
                                                    "P",
                                                    row.getLong("id")),
                                    author,
                                    excerpt,
                                    isPublic ? row.getString("campus_location") : null,
                                    isPublic ? row.getString("mood") : null,
                                    row.getInt("media_count")));
                });
        return cards;
    }
}
