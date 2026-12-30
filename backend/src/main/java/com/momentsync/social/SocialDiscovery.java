package com.momentsync.social;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.post.PostVisibility;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.*;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/social")
@Transactional(readOnly = true)
class SocialDiscovery {
    private final CurrentUserProvider users;
    private final SimilarityService similarity;
    private final UserRelationshipService relations;
    private final NamedParameterJdbcTemplate jdbc;

    SocialDiscovery(
            CurrentUserProvider users,
            SimilarityService similarity,
            UserRelationshipService relations,
            NamedParameterJdbcTemplate jdbc) {
        this.users = users;
        this.similarity = similarity;
        this.relations = relations;
        this.jdbc = jdbc;
    }

    record SimilarCard(
            String userId,
            String nickname,
            String avatarUrl,
            String bio,
            int similarityPercent,
            boolean followed,
            boolean friend,
            boolean mutual,
            Map<String, List<String>> common,
            List<String> recentPhotos) {}

    @GetMapping("/similar-users")
    ApiResponse<?> similar(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        long viewer = users.requireUserId();
        var pagination = new PageRequest(page, pageSize);
        var all = similarity.recommend(viewer);
        var slice = all.stream().skip(pagination.offset()).limit(pageSize).toList();
        if (slice.isEmpty()) {
            return ApiResponse.success(new PageResult<>(List.of(), all.size(), page, pageSize));
        }
        List<Long> ids = slice.stream().map(m -> Long.parseLong(m.userId())).toList();
        Map<Long, String[]> userMeta = new HashMap<>();
        jdbc.query(
                "SELECT id, avatar_url, COALESCE(bio,'') FROM `user` WHERE id IN (:ids)",
                Map.of("ids", ids),
                rs -> {
                    userMeta.put(rs.getLong(1), new String[] {rs.getString(2), rs.getString(3)});
                });
        var relMap = relations.relationships(viewer, ids);
        var now = PostVisibility.now();
        List<SimilarCard> enriched = new ArrayList<>(slice.size());
        for (var m : slice) {
            long uid = Long.parseLong(m.userId());
            String[] meta = userMeta.getOrDefault(uid, new String[] {null, ""});
            var rel = relMap.get(uid);
            List<String> photos =
                    jdbc.queryForList(
                            "SELECT pm.media_url FROM post p JOIN post_media pm ON pm.post_id=p.id"
                                    + " AND pm.media_type='IMAGE' WHERE p.user_id=:uid AND "
                                    + PostVisibility.PUBLIC
                                    + " ORDER BY p.created_at DESC, p.id DESC, pm.sort_order ASC,"
                                    + " pm.id ASC LIMIT 3",
                            Map.of("uid", uid, "now", now),
                            String.class);
            enriched.add(
                    new SimilarCard(
                            m.userId(),
                            m.nickname(),
                            meta[0],
                            meta[1],
                            m.similarityPercent(),
                            rel != null && rel.following(),
                            rel != null && rel.friend(),
                            rel != null && rel.mutual(),
                            m.common(),
                            photos));
        }
        return ApiResponse.success(new PageResult<>(enriched, all.size(), page, pageSize));
    }

    private static final String EVENT_DAY = "CAST(COALESCE(p.event_date,p.created_at) AS DATE)";

    @GetMapping("/resonances")
    ApiResponse<?> resonances(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        users.requireUserId();
        var pagination = new PageRequest(page, pageSize);
        String place =
                "SELECT 'LOCATION' AS kind,p.campus_location AS label,"
                        + EVENT_DAY
                        + " AS eventDay,COUNT(*) AS postCount, COUNT(DISTINCT p.user_id) AS"
                        + " userCount FROM post p WHERE p.campus_location IS NOT NULL AND "
                        + PostVisibility.PUBLIC
                        + " GROUP BY p.campus_location,"
                        + EVENT_DAY
                        + " HAVING COUNT(*)>=2";
        String topic =
                "SELECT 'TOPIC',t.name,"
                        + EVENT_DAY
                        + ",COUNT(*),COUNT(DISTINCT p.user_id) FROM post p JOIN post_tag pt ON"
                        + " pt.post_id=p.id JOIN tag t ON t.id=pt.tag_id WHERE t.status='ACTIVE'"
                        + " AND "
                        + PostVisibility.PUBLIC
                        + " GROUP BY t.name,"
                        + EVENT_DAY
                        + " HAVING COUNT(*)>=2";
        return ApiResponse.success(
                jdbc.query(
                        place
                                + " UNION ALL "
                                + topic
                                + " ORDER BY eventDay DESC,postCount DESC,kind,label LIMIT :size"
                                + " OFFSET :offset",
                        Map.of("now", PostVisibility.now(), "size", pageSize, "offset", pagination.offset()),
                        (rs, n) ->
                                new Resonance(
                                        rs.getString(1),
                                        rs.getString(2),
                                        rs.getDate(3).toLocalDate(),
                                        rs.getLong(4),
                                        rs.getLong(5))));
    }

    @GetMapping("/resonances/posts")
    ApiResponse<?> resonancePosts(
            @RequestParam String kind, @RequestParam String label,
            @RequestParam java.time.LocalDate eventDay,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        users.requireUserId();
        var pagination = new PageRequest(page, pageSize);
        String source = switch (kind) {
            case "LOCATION" -> " FROM post p WHERE p.campus_location=:label";
            case "TOPIC" -> " FROM post p JOIN post_tag pt ON pt.post_id=p.id"
                    + " JOIN tag t ON t.id=pt.tag_id WHERE t.status='ACTIVE' AND t.name=:label";
            default -> throw ApiException.invalid("共振类型无效");
        };
        String filter = source + " AND " + EVENT_DAY + "=:eventDay AND " + PostVisibility.PUBLIC;
        var params = Map.of("label", label, "eventDay", eventDay, "now", PostVisibility.now(),
                "size", pageSize, "offset", pagination.offset());
        var total = jdbc.queryForObject("SELECT COUNT(*)" + filter, params, Long.class);
        var items = jdbc.query("SELECT p.id,p.title" + filter + " ORDER BY p.id DESC LIMIT :size OFFSET :offset",
                params, (rs, n) -> new ResonancePost(rs.getString(1), rs.getString(2)));
        return ApiResponse.success(new PageResult<>(items, total, page, pageSize));
    }

    record ResonancePost(String id, String title) {}

    @GetMapping("/dual-timeline/{other}")
    ApiResponse<?> timeline(
            @PathVariable long other,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        long viewer = users.requireUserId();
        var relation = relations.relationships(viewer, List.of(other)).get(other);
        if (!relation.friend() && !relation.mutual())
            throw new ApiException(403, 40301, "仅好友或互关用户可见");
        var pagination = new PageRequest(page, pageSize);
        var params =
                Map.of(
                        "now", PostVisibility.now(),
                        "viewer",
                        viewer,
                        "other",
                        other,
                        "size",
                        pageSize,
                        "offset",
                        pagination.offset());
        String pair =
                "((x.user_id=:viewer AND p.user_id=:other) OR (x.user_id=:other AND"
                    + " p.user_id=:viewer))";
        String comments =
                "SELECT 'COMMENT' kind,x.created_at occurredAt,x.user_id actor,p.id postId,x.id"
                    + " eventId,p.title title FROM comment x JOIN post p ON p.id=x.post_id WHERE "
                        + pair
                        + " AND x.status='PUBLISHED' AND "
                        + PostVisibility.FOR_VIEWER;
        String reactions =
                "SELECT x.reaction_type,x.created_at,x.user_id,p.id,x.id,p.title FROM post_reaction"
                    + " x JOIN post p ON p.id=x.post_id WHERE "
                        + pair
                        + " AND x.reaction_type<>'FAVORITE' AND "
                        + PostVisibility.FOR_VIEWER;
        String follows =
                "SELECT 'FOLLOW',created_at,follower_id,NULL,follower_id,'关注' FROM user_follow"
                    + " WHERE (follower_id=:viewer AND followee_id=:other) OR (follower_id=:other"
                    + " AND followee_id=:viewer)";
        String union = comments + " UNION ALL " + reactions + " UNION ALL " + follows;
        var events =
                jdbc.query(
                        union
                                + " ORDER BY occurredAt DESC,kind,actor,eventId LIMIT :size OFFSET"
                                + " :offset",
                        params,
                        (rs, n) ->
                                new Event(
                                        rs.getString(1) + "-" + rs.getString(5),
                                        rs.getString(1),
                                        rs.getTimestamp(2).toLocalDateTime(),
                                        rs.getString(3),
                                        rs.getString(4),
                                        rs.getString(6)));
        var match = similarity.compare(viewer, other);
        var nickname =
                jdbc.queryForObject(
                        "SELECT nickname FROM `user` WHERE id=:other", params, String.class);
        var total =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM (" + union + ") timeline", params, Long.class);
        return ApiResponse.success(
                Map.of(
                        "events",
                        events,
                        "eventCount",
                        total,
                        "otherUser",
                        Map.of("id", Long.toString(other), "nickname", nickname),
                        "similarityPercent",
                        match.map(SimilarityService.Match::similarityPercent).orElse(0),
                        "common",
                        match.map(SimilarityService.Match::common).orElse(Map.of())));
    }

    record Resonance(
            String kind,
            String label,
            java.time.LocalDate eventDay,
            long postCount,
            long userCount) {}

    record Event(
            String id,
            String type,
            java.time.LocalDateTime createdAt,
            String actorId,
            String postId,
            String title) {}
}
