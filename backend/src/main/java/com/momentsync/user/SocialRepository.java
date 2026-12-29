package com.momentsync.user;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class SocialRepository {
    private static final String ACTIVE = "u.status='ACTIVE' AND u.role IN ('USER','ADMIN')";
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private final NamedParameterJdbcTemplate jdbc;

    SocialRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    boolean active(long id) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM `user` u WHERE u.id=:id AND " + ACTIVE,
                java.util.Map.of("id", id), Long.class) == 1;
    }

    boolean activeLocked(long id) {
        return !jdbc.queryForList("SELECT u.id FROM `user` u WHERE u.id=:id AND " + ACTIVE + " FOR UPDATE", java.util.Map.of("id", id), Long.class).isEmpty();
    }

    int follow(long from, long to) {
        return jdbc.update("INSERT IGNORE INTO user_follow(follower_id,followee_id) VALUES (:from,:to)", pair(from, to));
    }

    void unfollow(long from, long to) {
        jdbc.update("DELETE FROM user_follow WHERE follower_id=:from AND followee_id=:to", pair(from, to));
    }

    boolean anyFriendship(long from, long to) {
        return !jdbc.queryForList("SELECT user_id FROM friendship WHERE (user_id=:from AND friend_id=:to) OR (user_id=:to AND friend_id=:from) FOR UPDATE", pair(from, to), Long.class).isEmpty();
    }

    RequestRow createRequest(long from, long to, String message) {
        var key = new GeneratedKeyHolder();
        jdbc.update("INSERT INTO friend_request(sender_id,receiver_id,message) VALUES (:from,:to,:message)",
                pair(from, to).addValue("message", message), key, new String[]{"id"});
        return request(java.util.Objects.requireNonNull(key.getKey()).longValue(), false).orElseThrow();
    }

    Optional<RequestRow> request(long id, boolean lock) {
        var rows = jdbc.query("SELECT * FROM friend_request WHERE id=:id" + (lock ? " FOR UPDATE" : ""),
                java.util.Map.of("id", id), (rs, row) -> requestRow(rs));
        return rows.stream().findFirst();
    }

    void decide(long id, String status) {
        jdbc.update("UPDATE friend_request SET status=:status,updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                java.util.Map.of("id", id, "status", status));
    }

    int befriend(long from, long to) {
        return jdbc.update("INSERT IGNORE INTO friendship(user_id,friend_id) VALUES (:from,:to),(:to,:from)", pair(from, to));
    }

    void unfriend(long from, long to) {
        jdbc.update("DELETE FROM friendship WHERE (user_id=:from AND friend_id=:to) OR (user_id=:to AND friend_id=:from)", pair(from, to));
    }

    PageResult<FollowerResponse> followers(long viewer, long user, PageRequest page) {
        String source = " FROM user_follow f JOIN `user` u ON u.id=f.follower_id"
                + " WHERE f.followee_id=:user AND u.id<>:user AND " + ACTIVE;
        var params = new MapSqlParameterSource("user", user).addValue("viewer", viewer)
                .addValue("limit", page.pageSize()).addValue("offset", page.offset());
        long total = jdbc.queryForObject("SELECT COUNT(*)" + source, params, Long.class);
        var items = jdbc.query("SELECT u.id,u.nickname,u.avatar_url,"
                + " EXISTS(SELECT 1 FROM user_follow v WHERE v.follower_id=:viewer AND v.followee_id=u.id) AS followed"
                + source + " ORDER BY f.created_at DESC,u.id DESC LIMIT :limit OFFSET :offset",
                params, (rs, row) -> new FollowerResponse(rs.getString("id"), rs.getString("nickname"),
                        rs.getString("avatar_url"), rs.getBoolean("followed")));
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    PageResult<AuthorResponse> users(long user, String kind, PageRequest page) {
        String source = switch (kind) {
            case "following" -> "user_follow f JOIN `user` u ON u.id=f.followee_id WHERE f.follower_id=:user";
            case "friends" -> "friendship f JOIN `user` u ON u.id=f.friend_id WHERE f.user_id=:user AND EXISTS(SELECT 1 FROM friendship r WHERE r.user_id=u.id AND r.friend_id=:user)";
            default -> throw new IllegalArgumentException("Unknown relationship list");
        };
        source += " AND u.id<>:user AND " + ACTIVE;
        var params = new MapSqlParameterSource("user", user).addValue("limit", page.pageSize()).addValue("offset", page.offset());
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM " + source, params, Long.class);
        var items = jdbc.query("SELECT u.id,u.nickname,u.avatar_url FROM " + source + " ORDER BY f.created_at DESC,u.id DESC LIMIT :limit OFFSET :offset",
                params, (rs, row) -> new AuthorResponse(rs.getString("id"), rs.getString("nickname"), rs.getString("avatar_url")));
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    PageResult<FriendRequestResponse> requests(long user, boolean incoming, String status, PageRequest page) {
        String where = " WHERE " + (incoming ? "receiver_id" : "sender_id") + "=:user" + (status == null ? "" : " AND status=:status");
        var params = new MapSqlParameterSource("user", user).addValue("status", status).addValue("limit", page.pageSize()).addValue("offset", page.offset());
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM friend_request" + where, params, Long.class);
        var items = jdbc.query("SELECT q.*, u.nickname AS sender_name, u.avatar_url AS sender_avatar FROM "
                + "(SELECT * FROM friend_request" + where + " ORDER BY created_at DESC,id DESC LIMIT :limit OFFSET :offset) q "
                + "LEFT JOIN `user` u ON u.id=q.sender_id AND " + ACTIVE + " ORDER BY q.created_at DESC,q.id DESC",
                params, (rs, row) -> {
                    var r = requestRow(rs).response();
                    return new FriendRequestResponse(r.id(), r.senderId(), r.receiverId(), r.message(), r.status(),
                            r.createdAt(), r.updatedAt(), rs.getString("sender_name"), rs.getString("sender_avatar"));
                });
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    private static MapSqlParameterSource pair(long from, long to) {
        return new MapSqlParameterSource("from", from).addValue("to", to);
    }

    private static RequestRow requestRow(ResultSet rs) throws SQLException {
        return new RequestRow(rs.getLong("id"), rs.getLong("sender_id"), rs.getLong("receiver_id"), rs.getString("message"),
                rs.getString("status"), rs.getTimestamp("created_at").toLocalDateTime().format(TIME), rs.getTimestamp("updated_at").toLocalDateTime().format(TIME));
    }

    record RequestRow(long id, long sender, long receiver, String message, String status, String createdAt, String updatedAt) {
        FriendRequestResponse response() {
            return new FriendRequestResponse(Long.toString(id), Long.toString(sender), Long.toString(receiver), message, status, createdAt, updatedAt);
        }
    }
}
