package com.momentsync.post;

import com.momentsync.social.SimilarityService;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Repository
public class PostRepository {
    private final SimilarityService similarities;
    private final PostViews views;
    private static final DateTimeFormatter TIME =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final String POST_WITH_AUTHOR =
            """
            SELECT p.*, u.nickname, u.avatar_url,
              (SELECT COUNT(*) FROM post_reaction r WHERE r.post_id=p.id AND r.reaction_type<>'FAVORITE') AS reaction_count,
              (SELECT m.media_url FROM post_media m WHERE m.post_id=p.id AND m.media_type='IMAGE'
               ORDER BY m.sort_order,m.id LIMIT 1) AS image_url,
              (SELECT COUNT(*) FROM comment c WHERE c.post_id=p.id AND c.status='PUBLISHED') AS comment_count
            FROM post p JOIN `user` u ON u.id=p.user_id
            """;

    private final NamedParameterJdbcTemplate jdbc;

    PostRepository(
            NamedParameterJdbcTemplate jdbc, SimilarityService similarities, PostViews views) {
        this.jdbc = jdbc;
        this.similarities = similarities;
        this.views = views;
    }

    @Transactional(readOnly = true)
    public PageResult<PostResponse> search(
            long viewer,
            String keyword,
            Long tagId,
            int page,
            int pageSize,
            Map<String, String> filters,
            String tab) {
        SearchQuery query = SearchQuery.from(keyword, tagId, page, pageSize);
        PageRequest pagination = query.pagination();
        var params =
                new MapSqlParameterSource("limit", pagination.pageSize())
                        .addValue("offset", pagination.offset());
        params.addValue("viewer", viewer).addValue("now", PostVisibility.now());
        String where = " WHERE " + PostVisibility.FOR_VIEWER;
        if ("true".equals(filters.get("publicOnly"))) where += " AND p.visibility='PUBLIC'";
        if (!query.keyword().isEmpty()) {
            // 将通配符和转义符视为普通文字。
            String literal =
                    query.keyword().replace("!", "!!").replace("%", "!%").replace("_", "!_");
            params.addValue("keyword", "%" + literal + "%");
            where +=
                    " AND (p.title LIKE :keyword ESCAPE '!' OR p.content LIKE :keyword ESCAPE '!')";
        }
        if (query.tagId() != null) {
            params.addValue("tagId", query.tagId());
            where +=
                    " AND EXISTS (SELECT 1 FROM post_tag pt JOIN tag t ON t.id=pt.tag_id"
                            + " WHERE pt.post_id=p.id AND pt.tag_id=:tagId AND t.status='ACTIVE')";
        }

        if (filters.containsKey("tagIds") && !filters.get("tagIds").isBlank()) {
            String[] rawIds = filters.get("tagIds").split(",", -1);
            if (rawIds.length > 5) throw ApiException.invalid("最多筛选 5 个标签");
            for (int i = 0; i < rawIds.length; i++) {
                String key = "filterTag" + i;
                params.addValue(key, com.momentsync.memory.Inputs.id(rawIds[i]));
                where +=
                        " AND EXISTS(SELECT 1 FROM post_tag x JOIN tag t ON t.id=x.tag_id WHERE"
                                + " x.post_id=p.id AND t.status='ACTIVE' AND t.id=:"
                                + key
                                + ")";
            }
        }

        for (String field :
                List.of(
                        "mood",
                        "campusLocation",
                        "authorId",
                        "maxPostId",
                        "circleId",
                        "topicId",
                        "mediaType",
                        "publishedFrom",
                        "publishedTo",
                        "eventFrom",
                        "eventTo")) {
            String value = filters.get(field);
            if (value == null || value.isBlank()) continue;
            String predicate =
                    switch (field) {
                        case "mood" -> "p.mood=:mood";
                        case "campusLocation" -> "p.campus_location=:campusLocation";
                        case "maxPostId" -> "p.id<=:maxPostId";
                        case "authorId" -> "p.user_id=:authorId";
                        case "circleId" -> "p.circle_id=:circleId";
                        case "topicId" ->
                                "EXISTS (SELECT 1 FROM post_tag pt JOIN tag t ON t.id=pt.tag_id"
                                        + " WHERE pt.post_id=p.id AND t.status='ACTIVE' AND"
                                        + " pt.tag_id=:topicId)";
                        case "mediaType" ->
                                value.equals("TEXT")
                                        ? "NOT EXISTS(SELECT 1 FROM post_media m WHERE"
                                              + " m.post_id=p.id)"
                                        : "EXISTS (SELECT 1 FROM post_media m WHERE m.post_id=p.id"
                                              + " AND m.media_type=:mediaType)";
                        case "publishedFrom" -> "p.created_at>=:publishedFrom";
                        case "publishedTo" -> "p.created_at<=:publishedTo";
                        case "eventFrom" -> "p.event_date>=:eventFrom";
                        default -> "p.event_date<=:eventTo";
                    };
            if (field.equals("mediaType") && !List.of("TEXT", "IMAGE", "VIDEO").contains(value)) {
                throw ApiException.invalid("mediaType 须为 TEXT、IMAGE 或 VIDEO");
            }
            Object parameter = value;
            try {
                if (field.endsWith("Id")) {
                    long id = Long.parseLong(value);
                    if (id <= 0) throw new NumberFormatException();
                    parameter = id;
                } else if (field.endsWith("From") || field.endsWith("To")) {
                    var date = LocalDate.parse(value);
                    if (date.getYear() < 1000 || date.getYear() > 9999)
                        throw ApiException.invalid("日期年份须为 1000–9999");
                    parameter =
                            field.equals("publishedTo")
                                    ? date.atTime(23, 59, 59, 999_999_000)
                                    : date;
                }
            } catch (NumberFormatException | DateTimeException invalid) {
                throw ApiException.invalid("无效的筛选参数 " + field);
            }
            where += " AND " + predicate;
            params.addValue(field, parameter);
        }
        for (String prefix : List.of("published", "event")) {
            String from = filters.get(prefix + "From");
            String to = filters.get(prefix + "To");
            if (from != null
                    && !from.isBlank()
                    && to != null
                    && !to.isBlank()
                    && from.compareTo(to) > 0) throw ApiException.invalid("起始日期不能晚于结束日期");
        }
        String order =
                switch (filters.getOrDefault("sort", "latest")) {
                    case "latest" -> "";
                    case "rating" -> "p.rating_avg DESC,p.rating_count DESC,";
                    default -> throw ApiException.invalid("未知排序方式");
                };
        switch (tab) {
            case "friends" ->
                    where +=
                            " AND EXISTS (SELECT 1 FROM friendship f WHERE f.user_id=:viewer"
                                    + " AND f.friend_id=p.user_id)";
            case "following" ->
                    where +=
                            " AND EXISTS (SELECT 1 FROM user_follow f WHERE f.follower_id=:viewer"
                                    + " AND f.followee_id=p.user_id)";
            case "circle" ->
                    where +=
                            " AND EXISTS (SELECT 1 FROM circle_member cm JOIN circle c ON"
                                    + " c.id=cm.circle_id WHERE c.status='ACTIVE' AND"
                                    + " cm.circle_id=p.circle_id AND cm.user_id=:viewer)";
            case "hot" ->
                    order =
                            "((SELECT COUNT(*) FROM post_reaction r WHERE r.post_id=p.id) + (SELECT"
                                    + " COUNT(*) FROM comment c WHERE c.post_id=p.id AND"
                                    + " c.status='PUBLISHED') + p.rating_count) DESC,";
            case "similar" -> {
                var matches = similarities.recommend(viewer);
                if (matches.isEmpty()) where += " AND 1=0";
                else {
                    var rank = new StringBuilder("CASE p.user_id ");
                    var ids = new ArrayList<Long>();
                    for (var match : matches) {
                        long author = Long.parseLong(match.userId());
                        ids.add(author);
                        rank.append("WHEN ")
                                .append(author)
                                .append(" THEN ")
                                .append(match.similarityPercent())
                                .append(' ');
                    }
                    params.addValue("authors", ids);
                    where += " AND p.user_id IN (:authors)";
                    order = rank.append("END DESC,").toString();
                }
            }
            case "latest" -> {}
            default -> throw ApiException.invalid("未知首页分栏");
        }
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM post p" + where, params, Long.class);
        var items =
                readPosts(
                        where
                                + " ORDER BY "
                                + order
                                + "p.created_at DESC,p.id DESC LIMIT :limit OFFSET :offset",
                        params);
        return new PageResult<>(items, total, pagination.page(), pagination.pageSize());
    }

    PageResult<PostResponse> saved(long viewer, String type, PageRequest page) {
        var params =
                new MapSqlParameterSource("viewer", viewer)
                        .addValue("type", type)
                        .addValue("now", PostVisibility.now())
                        .addValue("limit", page.pageSize())
                        .addValue("offset", page.offset());
        String predicate =
                type.equals("REACTIONS") ? "r.reaction_type<>'FAVORITE'" : "r.reaction_type=:type";
        String subquery =
                " FROM post_reaction r WHERE r.post_id=p.id AND r.user_id=:viewer AND " + predicate;
        String where =
                " WHERE " + PostVisibility.FOR_VIEWER + " AND EXISTS (SELECT 1" + subquery + ")";
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM post p" + where, params, Long.class);
        var rows =
                readPosts(
                        where
                                + " ORDER BY (SELECT MAX(r.created_at)"
                                + subquery
                                + ") DESC,p.id DESC LIMIT :limit OFFSET :offset",
                        params);
        return new PageResult<>(rows, total, page.page(), page.pageSize());
    }

    PostResponse findVisible(long postId, long viewer) {
        return readPosts(
                        " WHERE p.id=:id AND " + PostVisibility.FOR_VIEWER,
                        new MapSqlParameterSource("id", postId)
                                .addValue("viewer", viewer)
                                .addValue("now", PostVisibility.now()))
                .stream()
                .findFirst()
                .orElseThrow(() -> new ApiException(404, 40401, "印记不存在或已不可见"));
    }

    private List<PostResponse> readPosts(String querySuffix, SqlParameterSource params) {
        var ids =
                jdbc.query(
                        "SELECT p.id FROM post p JOIN `user` u ON u.id=p.user_id" + querySuffix,
                        params,
                        (rs, n) -> rs.getLong(1));
        return views.read(ids, ((Number) params.getValue("viewer")).longValue());
    }

    @Transactional(propagation = Propagation.MANDATORY)
    void requireActiveTags(List<Long> ids) {
        if (ids.isEmpty()) {
            return;
        }
        // 锁定选中的标签，使有效性检查与发布写入处于同一事务。
        var active =
                jdbc.queryForList(
                        "SELECT id FROM tag WHERE id IN (:ids) AND status='ACTIVE' ORDER BY id FOR"
                                + " UPDATE",
                        Map.of("ids", ids),
                        Long.class);
        if (active.size() != ids.size()) {
            throw ApiException.invalid("标签不存在或已停用，请刷新后重新选择");
        }
    }

    @Transactional(propagation = Propagation.MANDATORY)
    long insert(long userId, CreatePostRequest request) {
        var params =
                new MapSqlParameterSource("userId", userId)
                        .addValue("title", request.title())
                        .addValue("content", request.content())
                        .addValue("mood", request.mood())
                        .addValue("location", request.campusLocation());
        var key = new GeneratedKeyHolder();
        jdbc.update(
                """
                INSERT INTO post(user_id,title,content,mood,campus_location,visibility,status)
                VALUES (:userId,:title,:content,:mood,:location,'PUBLIC','PUBLISHED')
                """,
                params,
                key,
                new String[] {"id"});
        long id = Objects.requireNonNull(key.getKey(), "数据库未返回印记 ID").longValue();
        if (request.imageUrl() != null) {
            jdbc.update(
                    "INSERT INTO post_media(post_id,media_type,media_url,sort_order) VALUES"
                            + " (:id,'IMAGE',:url,0)",
                    Map.of("id", id, "url", request.imageUrl()));
        }
        if (!request.tagIds().isEmpty()) {
            SqlParameterSource[] tags =
                    request.tagIds().stream()
                            .map(tagId ->
                                    new MapSqlParameterSource("id", id).addValue("tagId", tagId))
                            .toArray(SqlParameterSource[]::new);
            jdbc.batchUpdate("INSERT INTO post_tag(post_id,tag_id) VALUES (:id,:tagId)", tags);
        }
        return id;
    }

    public long visibleAuthor(long postId, long viewer, boolean lock) {
        var found =
                jdbc.queryForList(
                        "SELECT p.user_id FROM post p WHERE p.id=:id AND "
                                + PostVisibility.FOR_VIEWER
                                + (lock ? " FOR UPDATE" : ""),
                        Map.of("id", postId, "viewer", viewer, "now", PostVisibility.now()),
                        Long.class);
        if (found.isEmpty()) throw new ApiException(404, 40401, "印记不存在或已不可见");
        return found.get(0);
    }
}
