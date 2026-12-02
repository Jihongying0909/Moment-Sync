package com.momentsync.user;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import com.momentsync.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

/** Canonical active-account relationship queries; each batch uses one SQL statement. */
@Service
@Transactional(readOnly = true)
public class UserRelationshipService {
    private static final Relationship NONE = new Relationship(false, false, false);
    private final JdbcClient jdbc;

    public UserRelationshipService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public boolean isFollowing(long from, long to) {
        return relationships(from, java.util.List.of(to)).get(to).following();
    }

    public boolean isMutual(long first, long second) {
        return relationships(first, java.util.List.of(second)).get(second).mutual();
    }

    public boolean isFriend(long first, long second) {
        return relationships(first, java.util.List.of(second)).get(second).friend();
    }

    /** Current friendship guards for transactional writers. Lock viewer and all targets with UserLocks first,
     * before any conversation rows. Actual joined rows are locking reads, including both friendship directions;
     * an outer caller's older REPEATABLE READ snapshot cannot authorize a revoked friendship. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Set<Long> friendsLocked(long viewer, Collection<Long> otherIds) {
        if (viewer <= 0 || otherIds == null || otherIds.size() > 100
                || otherIds.stream().anyMatch(id -> id == null || id <= 0)) {
            throw ApiException.invalid("用户 ID 必须为正整数，每批最多 100 项");
        }
        if (otherIds.isEmpty()) return Set.of();
        return Set.copyOf(jdbc.sql("""
                SELECT f.friend_id FROM friendship f
                JOIN friendship r ON r.user_id=f.friend_id AND r.friend_id=f.user_id
                JOIN `user` u ON u.id=f.friend_id JOIN `user` v ON v.id=f.user_id
                WHERE f.user_id=:viewer AND f.friend_id IN (:ids) AND f.friend_id<>:viewer
                AND u.status='ACTIVE' AND u.role IN ('USER','ADMIN')
                AND v.status='ACTIVE' AND v.role IN ('USER','ADMIN') FOR UPDATE
                """).param("viewer", viewer).param("ids", otherIds).query(Long.class).list());
    }

    public Map<Long, Relationship> relationships(long viewer, Collection<Long> otherIds) {
        if (viewer <= 0 || otherIds == null || otherIds.size() > 100
                || otherIds.stream().anyMatch(id -> id == null || id <= 0)) {
            throw ApiException.invalid("用户 ID 必须为正整数，每批最多 100 项");
        }
        Map<Long, Relationship> result = new LinkedHashMap<>();
        otherIds.forEach(id -> result.put(id, NONE));
        if (result.isEmpty()) {
            return Map.of();
        }
        jdbc.sql("""
                SELECT u.id,
                EXISTS(SELECT 1 FROM user_follow WHERE follower_id=:viewer AND followee_id=u.id) following,
                EXISTS(SELECT 1 FROM user_follow WHERE follower_id=u.id AND followee_id=:viewer) followed_by,
                (EXISTS(SELECT 1 FROM friendship WHERE user_id=:viewer AND friend_id=u.id)
                 AND EXISTS(SELECT 1 FROM friendship WHERE user_id=u.id AND friend_id=:viewer)) friend
                FROM `user` u JOIN `user` v ON v.id=:viewer
                WHERE u.id IN (:ids) AND u.id<>:viewer
                AND u.status='ACTIVE' AND u.role IN ('USER','ADMIN')
                AND v.status='ACTIVE' AND v.role IN ('USER','ADMIN')
                """).param("viewer", viewer).param("ids", result.keySet())
                .query((rs, row) -> Map.entry(rs.getLong("id"), new Relationship(rs.getBoolean("following"),
                        rs.getBoolean("followed_by"), rs.getBoolean("friend"))))
                .list().forEach(entry -> result.put(entry.getKey(), entry.getValue()));
        return Map.copyOf(result);
    }
}
