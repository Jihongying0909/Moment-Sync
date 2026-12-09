package com.momentsync.scenery;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.momentsync.post.PostResponse;
import com.momentsync.post.PostViews;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;

@Service
@Transactional(readOnly = true)
class SceneryFeed {
    private static final String POSTS = """
            SELECT 'POST' AS kind,p.id,p.created_at FROM post p WHERE p.scenery_spot_id=:spot AND
            """ + PostVisibility.FOR_VIEWER;
    private static final String CARDS = """
            SELECT 'POSTCARD' AS kind,c.id,c.created_at FROM scenery_postcard c WHERE c.spot_id=:spot
              AND (c.user_id=:viewer OR (c.visibility='PUBLIC' AND c.status='APPROVED'))
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ScenerySpots spots;
    private final PostViews posts;
    private final Clock clock;

    SceneryFeed(NamedParameterJdbcTemplate jdbc, ScenerySpots spots, PostViews posts, Clock clock) {
        this.jdbc = jdbc;
        this.spots = spots;
        this.posts = posts;
        this.clock = clock;
    }

    record FeedPage(String scope, int page, int size, long total, List<Item> items) {}
    private record Key(String kind, long id) {}

    record Item(String itemType, String id, String authorId, String authorName, String authorAvatar,
                String coverUrl, String caption, long likeCount, long commentCount, String createdAt,
                String visibility, @JsonInclude(JsonInclude.Include.NON_NULL) String blessingText,
                @JsonInclude(JsonInclude.Include.NON_NULL) String templateCode) {
        static Item post(PostResponse post) {
            return new Item("POST", post.id(), post.author().id(), post.author().nickname(),
                    post.author().avatarUrl(), post.imageUrl(), post.title(), post.reactionCount(),
                    post.commentCount(), post.createdAt().replace(' ', 'T'), post.visibility(), null, null);
        }
    }

    FeedPage page(long viewer, long spotId, String scope, PageRequest page) {
        String query = switch (scope) {
            case "public" -> POSTS;
            case "postcards" -> CARDS;
            case "mine" -> POSTS + " AND p.user_id=:viewer UNION ALL " + CARDS + " AND c.user_id=:viewer";
            default -> throw ApiException.invalid("scope 须为 mine、public 或 postcards");
        };
        spots.requireSpot(spotId, false);
        var params = new MapSqlParameterSource("spot", spotId).addValue("viewer", viewer)
                .addValue("now", LocalDateTime.now(clock)).addValue("size", page.pageSize())
                .addValue("offset", page.offset());
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM (" + query + ") visible_items", params, Long.class);
        var keys = jdbc.query(query + " ORDER BY created_at DESC,id DESC,kind LIMIT :size OFFSET :offset",
                params, (rs, n) -> new Key(rs.getString("kind"), rs.getLong("id")));

        // Paginate the mixed timeline before loading either type, including when the two tables share an ID.
        var items = new HashMap<Key, Item>();
        var postIds = keys.stream().filter(k -> k.kind().equals("POST")).map(Key::id).toList();
        for (var post : posts.read(postIds, viewer)) {
            items.put(new Key("POST", Long.parseLong(post.id())), Item.post(post));
        }
        var cardIds = keys.stream().filter(k -> k.kind().equals("POSTCARD")).map(Key::id).toList();
        if (!cardIds.isEmpty()) {
            jdbc.query("""
                    SELECT c.*,u.nickname,u.avatar_url FROM scenery_postcard c JOIN `user` u ON u.id=c.user_id
                    WHERE c.id IN (:ids) AND c.spot_id=:spot
                      AND (c.user_id=:viewer OR (c.visibility='PUBLIC' AND c.status='APPROVED'))
                    """, params.addValue("ids", cardIds), (RowCallbackHandler) rs -> {
                var key = new Key("POSTCARD", rs.getLong("id"));
                var blessing = rs.getString("blessing_text");
                items.put(key, new Item(key.kind(), rs.getString("id"), rs.getString("user_id"),
                        rs.getString("nickname"), rs.getString("avatar_url"), rs.getString("image_url"),
                        blessing, 0, 0, rs.getObject("created_at", LocalDateTime.class).toString(),
                        rs.getString("visibility"), blessing, rs.getString("template_code")));
            });
        }
        return new FeedPage(scope, page.page(), page.pageSize(), total,
                keys.stream().map(items::get).filter(Objects::nonNull).toList());
    }
}
