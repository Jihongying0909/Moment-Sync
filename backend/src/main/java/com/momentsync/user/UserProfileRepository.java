package com.momentsync.user;

import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class UserProfileRepository {
    private final JdbcClient jdbc;

    UserProfileRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Profile> find(long id) {
        return jdbc.sql("SELECT id,username,nickname,avatar_url,bio,role FROM `user` WHERE id=:id AND status='ACTIVE' AND role IN ('USER','ADMIN')")
                .param("id", id).query((rs, row) -> new Profile(rs.getString("id"), rs.getString("username"),
                        rs.getString("nickname"), rs.getString("avatar_url"), rs.getString("bio"), rs.getString("role")))
                .optional();
    }

    List<Interest> interests(long id) {
        return jdbc.sql("""
                SELECT t.id,t.name FROM user_interest_tag i JOIN tag t ON t.id=i.tag_id
                WHERE i.user_id=:id AND t.status='ACTIVE' ORDER BY t.id
                """).param("id", id).query((rs, row) -> new Interest(rs.getString("id"), rs.getString("name"))).list();
    }

    boolean lockActiveUser(long id) {
        return jdbc.sql("SELECT id FROM `user` WHERE id=:id AND status='ACTIVE' FOR UPDATE")
                .param("id", id).query(Long.class).optional().isPresent();
    }

    boolean activeTags(List<Long> ids) {
        if (ids.isEmpty()) {
            return true;
        }
        return jdbc.sql("SELECT id FROM tag WHERE id IN (:ids) AND status='ACTIVE' ORDER BY id FOR UPDATE")
                .param("ids", ids).query(Long.class).list().size() == ids.size();
    }

    void replace(long id, ProfileRequest request) {
        jdbc.sql("UPDATE `user` SET nickname=:nickname,avatar_url=:avatar,bio=:bio WHERE id=:id")
                .param("id", id).param("nickname", request.nickname())
                .param("avatar", request.avatarUrl()).param("bio", request.bio()).update();
        jdbc.sql("DELETE FROM user_interest_tag WHERE user_id=:id").param("id", id).update();
        for (long tagId : request.tagIds()) {
            jdbc.sql("INSERT INTO user_interest_tag (user_id,tag_id) VALUES (:userId,:tagId)")
                    .param("userId", id).param("tagId", tagId).update();
        }
    }

    RelationshipSummary relationships(long viewerId, long profileId) {
        return jdbc.sql("""
                SELECT
                  (SELECT COUNT(*) FROM user_follow f JOIN `user` u ON u.id=f.followee_id AND u.status='ACTIVE' WHERE f.follower_id=:id AND f.followee_id<>:id) following_count,
                  (SELECT COUNT(*) FROM user_follow f JOIN `user` u ON u.id=f.follower_id AND u.status='ACTIVE' WHERE f.followee_id=:id AND f.follower_id<>:id) follower_count,
                  (SELECT COUNT(*) FROM friendship f JOIN `user` u ON u.id=f.friend_id AND u.status='ACTIVE' WHERE f.user_id=:id AND f.friend_id<>:id) friend_count,
                  EXISTS(SELECT 1 FROM user_follow WHERE follower_id=:viewer AND followee_id=:id AND :viewer<>:id) following,
                  EXISTS(SELECT 1 FROM user_follow WHERE follower_id=:id AND followee_id=:viewer AND :viewer<>:id) followed_by,
                  EXISTS(SELECT 1 FROM friendship WHERE user_id=:viewer AND friend_id=:id AND :viewer<>:id) friend
                """).param("id", profileId).param("viewer", viewerId)
                .query((rs, row) -> new RelationshipSummary(rs.getLong("following_count"), rs.getLong("follower_count"),
                        rs.getLong("friend_count"), rs.getBoolean("following"), rs.getBoolean("followed_by"), rs.getBoolean("friend")))
                .single();
    }

    record Profile(String id, String username, String nickname, String avatarUrl, String bio, String role) {}
    record Interest(String id, String name) {}
    record RelationshipSummary(long followingCount, long followerCount, long friendCount,
                               boolean following, boolean followedBy, boolean friend) {}
}
