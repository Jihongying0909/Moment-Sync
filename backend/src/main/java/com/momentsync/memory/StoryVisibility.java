package com.momentsync.memory;

public final class StoryVisibility {
    private StoryVisibility() {}

    public static final String FRIEND =
            """
            EXISTS(SELECT 1 FROM friendship f WHERE f.user_id=:viewer AND f.friend_id=s.owner_id)
            AND EXISTS(SELECT 1 FROM friendship f WHERE f.user_id=s.owner_id AND f.friend_id=:viewer)
            """;
    public static final String COLLABORATOR =
            """
            EXISTS(SELECT 1 FROM story_collaborator sc WHERE sc.story_id=s.id AND sc.user_id=:viewer)
            AND (
            """
                    + FRIEND
                    + ")";
    public static final String READABLE =
            """
            s.status='ACTIVE' AND EXISTS(SELECT 1 FROM `user` owner WHERE owner.id=s.owner_id AND owner.status='ACTIVE') AND (s.owner_id=:viewer OR s.visibility='PUBLIC' OR (
            """
                    + COLLABORATOR
                    + ") OR (s.visibility='CONNECTIONS' AND ("
                    + FRIEND
                    + """
                    OR EXISTS(SELECT 1 FROM user_follow f WHERE f.follower_id=:viewer AND f.followee_id=s.owner_id))))
                    """;
}
