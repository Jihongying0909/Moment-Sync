package com.momentsync.user;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

@RestController
class UserDiscoveryController {
    private final JdbcClient db;
    private final CurrentUserProvider current;

    UserDiscoveryController(JdbcClient db, CurrentUserProvider current) {
        this.db = db;
        this.current = current;
    }

    record Person(String id, String nickname, String avatarUrl, boolean friend, boolean exactAccount) {}
    record Results(List<Person> items, boolean hasMore) {}

    @GetMapping("/api/users/search")
    ApiResponse<Results> search(@RequestParam String keyword, @RequestParam(defaultValue="1") int page) {
        long me = current.requireUserId();
        String term = keyword.strip();
        if (term.isEmpty() || term.length() > 64) throw ApiException.invalid("请输入 1–64 个字符");
        var paging = new PageRequest(page, 20);
        var rows = db.sql("""
                SELECT u.id,u.nickname,u.avatar_url,u.username=:term AS exact_account,
                       EXISTS(SELECT 1 FROM friendship f WHERE f.user_id=:me AND f.friend_id=u.id) AS is_friend
                FROM `user` u
                WHERE u.id<>:me AND u.status='ACTIVE' AND u.role IN ('USER','ADMIN')
                  AND (LOCATE(:term,u.username)=1 OR LOCATE(:term,u.nickname)>0)
                ORDER BY exact_account DESC,(u.nickname=:term) DESC,u.id
                LIMIT 21 OFFSET :offset
                """).param("me", me).param("term", term).param("offset", paging.offset())
                .query((rs, n) -> new Person(rs.getString("id"), rs.getString("nickname"),
                        rs.getString("avatar_url"), rs.getBoolean("is_friend"), rs.getBoolean("exact_account")))
                .list();
        return ApiResponse.success(new Results(rows.stream().limit(20).toList(), rows.size()>20));
    }

    @GetMapping("/api/users/{id}/pending-request")
    ApiResponse<String> pending(@PathVariable long id) {
        long me = current.requireUserId();
        var direction = db.sql("""
                SELECT CASE WHEN sender_id=:me THEN 'outgoing' ELSE 'incoming' END
                FROM friend_request WHERE status='PENDING'
                  AND ((sender_id=:me AND receiver_id=:id) OR (receiver_id=:me AND sender_id=:id))
                ORDER BY id DESC LIMIT 1
                """).param("me", me).param("id", id).query(String.class).optional();
        return ApiResponse.success(direction.orElse("none"));
    }
}
