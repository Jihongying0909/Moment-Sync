package com.momentsync.memory;

import com.momentsync.post.*;
import com.momentsync.social.SimilarityService;
import com.momentsync.web.ApiException;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@Transactional(readOnly = true)
public class MemoryService {
    private final NamedParameterJdbcTemplate jdbc;
    private final PostViews posts;
    private final SimilarityService similarity;
    private final Clock clock;

    MemoryService(
            NamedParameterJdbcTemplate jdbc,
            PostViews posts,
            SimilarityService similarity,
            Clock clock) {
        this.jdbc = jdbc;
        this.posts = posts;
        this.similarity = similarity;
        this.clock = clock;
    }

    public Map<String, Object> timeline(long viewer, Map<String, String> query) {
        var all = ownPosts(viewer);
        Integer year = number(query, "year", 1000, 9999),
                month = number(query, "month", 1, 12),
                day = number(query, "day", 1, 31);
        if (month != null && year == null || day != null && month == null)
            throw ApiException.invalid("月份须同时指定年份，日期须同时指定年月");
        if (day != null)
            try {
                LocalDate.of(year, month, day);
            } catch (DateTimeException e) {
                throw ApiException.invalid("日期无效");
            }
        LocalDate
                from = query.containsKey("startDate") ? Inputs.date(query.get("startDate")) : null,
                to = query.containsKey("endDate") ? Inputs.date(query.get("endDate")) : null;
        if (from != null && to != null && from.isAfter(to))
            throw ApiException.invalid("起始日期须早于结束日期");
        String tag =
                query.containsKey("tagId") ? Long.toString(Inputs.id(query.get("tagId"))) : null;
        var filtered =
                all.stream()
                        .filter(p -> {
                            LocalDate d = date(p);
                            return (year == null || d.getYear() == year)
                                    && (month == null || d.getMonthValue() == month)
                                    && (day == null || d.getDayOfMonth() == day)
                                    && (from == null || !d.isBefore(from))
                                    && (to == null || !d.isAfter(to))
                                    && (tag == null
                                            || p.tags().stream().anyMatch(t -> t.id().equals(tag)));
                        })
                        .toList();
        var groups = new LinkedHashMap<String, List<PostResponse>>();
        filtered.forEach(p ->
                groups.computeIfAbsent(date(p).toString().substring(0, 7), k -> new ArrayList<>())
                        .add(p));
        LocalDate today = LocalDate.now(clock);
        var out = new LinkedHashMap<String, Object>();
        out.put(
                "groups",
                groups.entrySet().stream()
                        .map(e ->
                                Map.of(
                                        "key",
                                        e.getKey(),
                                        "year",
                                        e.getKey().substring(0, 4),
                                        "month",
                                        e.getKey().substring(5),
                                        "label",
                                        e.getKey(),
                                        "items",
                                        e.getValue()))
                        .toList());
        out.put(
                "onThisDay",
                all.stream()
                        .filter(p -> {
                            LocalDate d = date(p);
                            return d.equals(today.minusYears(1));
                        })
                        .toList());
        out.put("moodStats", counts(filtered, PostResponse::mood, "mood"));
        out.put("footprints", counts(filtered, PostResponse::campusLocation, "location"));
        out.put("tagStats", tagCounts(filtered));
        if ("true".equals(query.get("notebook"))) {
            out.put("notebook", JournalStats.from(all, today));
        }
        out.put(
                "availableYears",
                all.stream()
                        .map(p -> date(p).getYear())
                        .distinct()
                        .sorted(Comparator.reverseOrder())
                        .toList());
        out.put("total", filtered.size());
        return out;
    }

    public List<Map<String, Object>> capsules(long viewer) {
        var now = LocalDateTime.now(clock);
        return jdbc.query(
                "SELECT id,title,unlock_at,created_at FROM post WHERE user_id=:u AND"
                    + " status='PUBLISHED' AND unlock_at IS NOT NULL ORDER BY unlock_at DESC,id"
                    + " DESC",
                Map.of("u", viewer),
                (rs, n) -> {
                    long id = rs.getLong("id");
                    LocalDateTime unlock = rs.getObject("unlock_at", LocalDateTime.class);
                    boolean locked = unlock.isAfter(now);
                    var out = new LinkedHashMap<String, Object>();
                    out.put("id", Long.toString(id));
                    out.put("title", rs.getString("title"));
                    out.put("unlockAt", Inputs.format(unlock));
                    out.put(
                            "createdAt",
                            Inputs.format(rs.getObject("created_at", LocalDateTime.class)));
                    out.put("locked", locked);
                    out.put("canDelete", true);
                    out.put("canEdit", !locked);
                    if (!locked) {
                        var p = posts.one(id, viewer);
                        out.put("content", p.content());
                        out.put("imageUrl", p.imageUrl());
                        out.put("media", p.media());
                        out.put("eventDate", p.eventDate());
                        out.put("visibility", p.visibility());
                    }
                    return out;
                });
    }

    public Map<String, Object> annual(long viewer, String requestedYear) {
        int year =
                requestedYear == null
                        ? LocalDate.now(clock).getYear()
                        : Objects.requireNonNull(
                                number(Map.of("year", requestedYear), "year", 1000, 9999));
        var list = ownPosts(viewer).stream().filter(p -> date(p).getYear() == year).toList();
        var out = new LinkedHashMap<String, Object>();
        out.put("year", year);
        out.put("postCount", list.size());
        out.put(
                "imageCount",
                list.stream()
                        .flatMap(p -> p.media().stream())
                        .filter(m -> m.type().equals("IMAGE"))
                        .count());
        out.put(
                "videoCount",
                list.stream()
                        .flatMap(p -> p.media().stream())
                        .filter(m -> m.type().equals("VIDEO"))
                        .count());
        out.put("activeDays", list.stream().map(MemoryService::date).distinct().count());
        var months = counts(list, p -> Integer.toString(date(p).getMonthValue()), "month");
        out.put("mostActiveMonth", months.isEmpty() ? null : months.get(0).get("month"));
        out.put("topTags", tagCounts(list));
        out.put("topLocations", counts(list, PostResponse::campusLocation, "location"));
        out.put("moodDistribution", counts(list, PostResponse::mood, "mood"));
        var interactions = new LinkedHashMap<String, Long>();
        for (String key : List.of("comments", "reactions", "favorites", "ratings"))
            interactions.put(key, 0L);
        if (!list.isEmpty()) {
            var params =
                    Map.of(
                            "ids",
                            list.stream().map(p -> Long.parseLong(p.id())).toList(),
                            "u",
                            viewer);
            interactions.put(
                    "comments",
                    jdbc.queryForObject(
                            "SELECT COUNT(*) FROM comment WHERE post_id IN (:ids) AND"
                                + " status='PUBLISHED' AND user_id<>:u",
                            params,
                            Long.class));
            interactions.put(
                    "reactions",
                    jdbc.queryForObject(
                            "SELECT COUNT(*) FROM post_reaction WHERE post_id IN (:ids) AND"
                                + " reaction_type<>'FAVORITE' AND user_id<>:u",
                            params,
                            Long.class));
            interactions.put(
                    "favorites",
                    jdbc.queryForObject(
                            "SELECT COUNT(*) FROM post_reaction WHERE post_id IN (:ids) AND"
                                + " reaction_type='FAVORITE' AND user_id<>:u",
                            params,
                            Long.class));
            interactions.put(
                    "ratings",
                    jdbc.queryForObject(
                            "SELECT COUNT(*) FROM post_rating WHERE post_id IN (:ids) AND"
                                + " user_id<>:u",
                            params,
                            Long.class));
        }
        interactions.put("total", interactions.values().stream().mapToLong(Long::longValue).sum());
        out.put("interactionsReceived", interactions);
        out.put(
                "highlightPost",
                list.stream()
                        .max(
                                Comparator.comparingLong((PostResponse p) ->
                                                p.commentCount()
                                                        + p.reactionCount()
                                                        + p.ratingCount())
                                        .thenComparing(PostResponse::createdAt)
                                        .thenComparing(p -> Long.parseLong(p.id())))
                        .orElse(null));
        var buddy = similarity.recommend(viewer).stream().findFirst();
        out.put(
                "similarBuddy",
                buddy.map(
                                m -> {
                                    var b = new LinkedHashMap<String, Object>();
                                    b.put("userId", m.userId());
                                    b.put("nickname", m.nickname());
                                    b.put("similarityPercent", m.similarityPercent());
                                    b.put(
                                            "commonSummary",
                                            m.common().values().stream()
                                                    .flatMap(Collection::stream)
                                                    .distinct()
                                                    .collect(Collectors.joining("、")));
                                    b.put(
                                            "avatarUrl",
                                            jdbc.queryForObject(
                                                    "SELECT avatar_url FROM `user` WHERE id=:id",
                                                    Map.of("id", Long.parseLong(m.userId())),
                                                    String.class));
                                    return b;
                                })
                        .orElse(null));
        return out;
    }

    private List<PostResponse> ownPosts(long viewer) {
        return posts.read(
                jdbc.queryForList(
                        "SELECT p.id FROM post p WHERE p.user_id=:viewer AND "
                                + PostVisibility.PUBLISHED_UNLOCKED
                                + " ORDER BY COALESCE(p.event_date,CAST(p.created_at AS DATE))"
                                + " DESC,p.created_at DESC,p.id DESC",
                        Map.of("viewer", viewer, "now", LocalDateTime.now(clock)),
                        Long.class),
                viewer);
    }

    private static LocalDate date(PostResponse p) {
        return LocalDate.parse(
                p.eventDate() == null ? p.createdAt().substring(0, 10) : p.eventDate());
    }

    private static Integer number(Map<String, String> q, String key, int min, int max) {
        if (!q.containsKey(key)) return null;
        try {
            if (!q.get(key).matches("[0-9]{1,4}")) throw new NumberFormatException();
            int n = Integer.parseInt(q.get(key));
            if (n < min || n > max) throw new NumberFormatException();
            return n;
        } catch (NumberFormatException e) {
            throw ApiException.invalid(key + " 不在有效范围");
        }
    }

    private static List<Map<String, Object>> counts(
            List<PostResponse> list, Function<PostResponse, String> key, String field) {
        var counts = new TreeMap<String, Long>();
        for (var p : list) {
            String value = key.apply(p);
            if (value != null && !value.isBlank()) counts.merge(value, 1L, Long::sum);
        }
        return counts.entrySet().stream()
                .sorted(
                        Map.Entry.<String, Long>comparingByValue()
                                .reversed()
                                .thenComparing(Map.Entry.comparingByKey()))
                .map(e -> Map.<String, Object>of(field, e.getKey(), "count", e.getValue()))
                .toList();
    }

    private static List<Map<String, Object>> tagCounts(List<PostResponse> list) {
        var counts = new LinkedHashMap<PostResponse.Tag, Long>();
        list.forEach(p -> p.tags().forEach(t -> counts.merge(t, 1L, Long::sum)));
        return counts.entrySet().stream()
                .sorted(
                        Map.Entry.<PostResponse.Tag, Long>comparingByValue()
                                .reversed()
                                .thenComparing(e -> e.getKey().id()))
                .map(e ->
                        Map.<String, Object>of(
                                "id",
                                e.getKey().id(),
                                "name",
                                e.getKey().name(),
                                "count",
                                e.getValue()))
                .toList();
    }
}
