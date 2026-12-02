package com.momentsync.agent;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;

import com.momentsync.post.PostVisibility;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class AgentResults {
    static final int LIMIT = 10;
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final JdbcClient jdbc;

    AgentResults(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<Post> readablePosts(List<Long> candidates, long viewer, boolean ownOnly) {
        var ids = candidates.stream().filter(Objects::nonNull).filter(id -> id > 0).distinct().limit(LIMIT).toList();
        if (ids.isEmpty()) return List.of();

        var found = new HashMap<Long, Post>();
        jdbc.sql("""
                SELECT p.id,p.title,p.content,p.mood,p.campus_location,p.event_date,p.created_at FROM post p
                WHERE p.id IN (:ids) AND
                """ + PostVisibility.FOR_VIEWER + (ownOnly ? " AND p.user_id=:viewer" : ""))
                .param("ids", ids).param("viewer", viewer).param("now", PostVisibility.now()).query(rs -> {
                    long id = rs.getLong("id");
                    found.put(id, new Post(Long.toString(id), rs.getString("title"), excerpt(rs.getString("content")),
                            Objects.toString(rs.getString("mood"), ""), Objects.toString(rs.getString("campus_location"), ""),
                            Objects.toString(rs.getObject("event_date", LocalDate.class), null),
                            rs.getTimestamp("created_at").toLocalDateTime().format(TIME)));
                });
        return ids.stream().map(found::get).filter(Objects::nonNull).toList();
    }

    List<SimilarUser> activeMatches(List<AgentRecommendation.Match> candidates, long viewer) {
        var matches = new LinkedHashMap<Long, AgentRecommendation.Match>();
        candidates.stream().filter(match -> match.userId() > 0 && match.userId() != viewer
                && match.similarityPercent() >= 0 && match.similarityPercent() <= 100)
                .limit(LIMIT).forEach(match -> matches.putIfAbsent(match.userId(), match));
        if (matches.isEmpty()) return List.of();

        var users = new HashMap<Long, SimilarUser>();
        jdbc.sql("""
                SELECT u.id,u.nickname,EXISTS (
                    SELECT 1 FROM user_follow f WHERE f.follower_id=:viewer AND f.followee_id=u.id
                ) AS followed
                FROM `user` u WHERE u.id IN (:ids) AND u.status='ACTIVE' AND u.role='USER'
                """).param("viewer", viewer).param("ids", matches.keySet()).query(rs -> {
                    long id = rs.getLong("id");
                    var match = matches.get(id);
                    users.put(id, new SimilarUser(Long.toString(id), rs.getString("nickname"),
                            match.similarityPercent(), match.commonPoints(), match.reason(), rs.getBoolean("followed")));
                });
        return matches.keySet().stream().map(users::get).filter(Objects::nonNull).toList();
    }

    private static String excerpt(String content) {
        if (content.codePointCount(0, content.length()) <= 120) return content;
        return content.substring(0, content.offsetByCodePoints(0, 120)) + "…";
    }

    record Post(String id, String title, String excerpt, String mood, String campusLocation, String eventDate,
                String createdAt) {}
    record SimilarUser(String userId, String nickname, int similarityPercent, List<String> commonPoints,
                       String reason, boolean followed) {}
}
