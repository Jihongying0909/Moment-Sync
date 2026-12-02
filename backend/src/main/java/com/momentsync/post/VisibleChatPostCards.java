package com.momentsync.post;

import com.momentsync.chat.ChatPostCards;
import com.momentsync.chat.PostCardPreview;
import com.momentsync.web.AuthorResponse;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class VisibleChatPostCards implements ChatPostCards {
    private final NamedParameterJdbcTemplate jdbc;

    VisibleChatPostCards(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Map<Long, PostCardPreview> resolve(long viewerId, Collection<Long> postIds) {
        if (postIds.isEmpty()) return Map.of();
        var parameters = Map.of("ids", postIds, "viewer", viewerId, "now", PostVisibility.now());
        Map<Long, PostCardPreview> cards = new HashMap<>();
        jdbc.query("""
                SELECT p.id, p.title, p.user_id, u.nickname, u.avatar_url,
                       CASE WHEN p.visibility='PUBLIC' THEN (
                           SELECT m.media_url FROM post_media m
                           WHERE m.post_id=p.id AND m.media_type='IMAGE'
                           ORDER BY m.sort_order, m.id LIMIT 1
                       ) END AS image_url
                FROM post p JOIN `user` u ON u.id=p.user_id
                WHERE p.id IN (:ids) AND
                """ + PostVisibility.FOR_VIEWER, parameters, row -> {
            var author = new AuthorResponse(row.getString("user_id"), row.getString("nickname"), row.getString("avatar_url"));
            cards.put(row.getLong("id"), new PostCardPreview(row.getString("id"), row.getString("title"),
                    row.getString("image_url"), author));
        });
        return cards;
    }
}
