package com.momentsync.post;

import com.momentsync.media.MediaAssets;
import com.momentsync.memory.Inputs;
import com.momentsync.web.AuthorResponse;

import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
@Transactional(readOnly = true)
public class PostViews {
    private final NamedParameterJdbcTemplate jdbc;
    private final MediaAssets assets;
    private final Clock clock;

    public PostViews(NamedParameterJdbcTemplate jdbc, MediaAssets assets, Clock clock) {
        this.jdbc = jdbc;
        this.assets = assets;
        this.clock = clock;
    }

    public PostResponse one(long id, long viewer) {
        return read(List.of(id), viewer).stream().findFirst().orElseThrow(Inputs::missing);
    }

    public List<PostResponse> read(Collection<Long> ids, long viewer) {
        if (ids.isEmpty()) return List.of();
        var params =
                Map.<String, Object>of(
                        "ids", ids, "viewer", viewer, "now", LocalDateTime.now(clock));
        var tags = new HashMap<Long, List<PostResponse.Tag>>();
        var mediaUrls = assets.issuer(viewer);
        jdbc.query(
                "SELECT pt.post_id,t.id,t.name FROM post_tag pt JOIN tag t ON t.id=pt.tag_id WHERE"
                        + " pt.post_id IN (:ids) AND t.status='ACTIVE' ORDER BY t.id",
                params,
                (RowCallbackHandler)
                        rs ->
                                tags.computeIfAbsent(rs.getLong(1), k -> new ArrayList<>())
                                        .add(
                                                new PostResponse.Tag(
                                                        rs.getString(2), rs.getString(3))));
        var media = new HashMap<Long, List<PostResponse.Media>>();
        // Check visibility before signing any media references.
        jdbc.query(
                "SELECT m.* FROM post_media m JOIN post p ON p.id=m.post_id WHERE p.id IN (:ids)"
                        + " AND "
                        + PostVisibility.FOR_VIEWER
                        + " ORDER BY m.sort_order,m.id",
                params,
                (RowCallbackHandler)
                        rs -> {
                            long id = rs.getLong("post_id");
                            media.computeIfAbsent(id, k -> new ArrayList<>())
                                    .add(
                                            new PostResponse.Media(
                                                    rs.getString("media_type"),
                                                    mediaUrls.url(
                                                            rs.getString("media_url"), "P", id),
                                                    rs.getInt("sort_order")));
                        });
        var reactions = new HashMap<Long, List<String>>();
        jdbc.query(
                "SELECT post_id,reaction_type FROM post_reaction WHERE post_id IN (:ids) AND"
                        + " user_id=:viewer ORDER BY reaction_type",
                params,
                (RowCallbackHandler)
                        rs ->
                                reactions
                                        .computeIfAbsent(rs.getLong(1), k -> new ArrayList<>())
                                        .add(rs.getString(2)));
        var rows =
                jdbc.query(
                        """
                        SELECT p.*,u.nickname,u.avatar_url,s.name AS scenery_spot_name,
                          (SELECT COUNT(*) FROM comment c WHERE c.post_id=p.id AND c.status='PUBLISHED') comments,
                          (SELECT COUNT(*) FROM post_reaction r WHERE r.post_id=p.id AND r.reaction_type<>'FAVORITE') reactions,
                          (SELECT COUNT(*) FROM post_reaction r WHERE r.post_id=p.id AND r.reaction_type='RESONATE') like_count,
                          (SELECT r.score FROM post_rating r WHERE r.post_id=p.id AND r.user_id=:viewer) my_rating
                        FROM post p JOIN `user` u ON u.id=p.user_id
                        LEFT JOIN scenery_spot s ON s.id=p.scenery_spot_id WHERE p.id IN (:ids) AND
                        """
                                + PostVisibility.FOR_VIEWER,
                        params,
                        (rs, n) -> {
                            long id = rs.getLong("id");
                            var list = media.getOrDefault(id, List.of());
                            return new PostResponse(
                                    Long.toString(id),
                                    rs.getString("title"),
                                    rs.getString("content"),
                                    new AuthorResponse(
                                            rs.getString("user_id"),
                                            rs.getString("nickname"),
                                            rs.getString("avatar_url")),
                                    list.stream()
                                            .filter(m -> m.type().equals("IMAGE"))
                                            .map(PostResponse.Media::url)
                                            .findFirst()
                                            .orElse(null),
                                    rs.getString("mood"),
                                    rs.getString("campus_location"),
                                    tags.getOrDefault(id, List.of()),
                                    rs.getLong("comments"),
                                    Inputs.format(rs.getTimestamp("created_at").toLocalDateTime()),
                                    rs.getDouble("rating_avg"),
                                    rs.getInt("rating_count"),
                                    rs.getLong("reactions"),
                                    rs.getString("event_date"),
                                    rs.getString("circle_id"),
                                    list,
                                    rs.getString("visibility"),
                                    Inputs.format(rs.getObject("unlock_at", LocalDateTime.class)),
                                    rs.getInt("my_rating"),
                                    reactions.getOrDefault(id, List.of()),
                                    rs.getLong("user_id") == viewer,
                                    rs.getLong("user_id") == viewer,
                                    rs.getString("scenery_spot_id"),
                                    rs.getString("scenery_spot_name"), rs.getLong("like_count"));
                        });
        Map<Long, PostResponse> byId = new HashMap<>();
        rows.forEach(r -> byId.put(Long.parseLong(r.id()), r));
        return ids.stream().distinct().map(byId::get).filter(Objects::nonNull).toList();
    }
}
