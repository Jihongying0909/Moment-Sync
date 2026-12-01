package com.momentsync.post;

import java.time.LocalDateTime;
import java.time.ZoneId;

/** SQL predicates for queries with post alias p and a shared :now value per request. */
public final class PostVisibility {
    private static final ZoneId CAMPUS_ZONE = ZoneId.of("Asia/Shanghai");
    private static final String PUBLISHED_UNLOCKED = """
            p.status='PUBLISHED' AND (p.unlock_at IS NULL OR p.unlock_at<=:now)
            """;

    public static final String PUBLIC = PUBLISHED_UNLOCKED + " AND p.visibility='PUBLIC' ";
    public static final String FOR_VIEWER = PUBLISHED_UNLOCKED + """
            AND (p.visibility='PUBLIC' OR p.user_id=:viewer OR (
                p.visibility='CONNECTIONS'
                AND EXISTS (SELECT 1 FROM `user` u WHERE u.id=p.user_id AND u.status='ACTIVE'
                            AND u.role IN ('USER','ADMIN'))
                AND (
                    EXISTS (SELECT 1 FROM user_follow f WHERE f.follower_id=:viewer AND f.followee_id=p.user_id)
                    OR (
                        EXISTS (SELECT 1 FROM friendship f WHERE f.user_id=:viewer AND f.friend_id=p.user_id)
                        AND EXISTS (SELECT 1 FROM friendship f WHERE f.user_id=p.user_id AND f.friend_id=:viewer)
                    )
                )
            ))
            """;

    private PostVisibility() {}

    public static LocalDateTime now() {
        return LocalDateTime.now(CAMPUS_ZONE);
    }
}
