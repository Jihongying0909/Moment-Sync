package com.momentsync.user;

import java.util.List;

import com.momentsync.user.UserProfileRepository.Interest;
import com.momentsync.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class UserProfileService {
    private final UserProfileRepository profiles;
    private final UserRelationshipService relationships;

    UserProfileService(UserProfileRepository profiles, UserRelationshipService relationships) {
        this.profiles = profiles;
        this.relationships = relationships;
    }

    @Transactional(readOnly = true)
    public CurrentProfile current(long userId) {
        var profile = profiles.find(userId)
                .orElseThrow(() -> new ApiException(401, 40101, "登录已失效，请重新登录"));
        return new CurrentProfile(profile.id(), profile.username(), profile.nickname(), profile.avatarUrl(),
                profile.role(), profile.bio(), profiles.interests(userId));
    }

    @Transactional
    public CurrentProfile replace(long userId, ProfileRequest request) {
        if (!profiles.lockActiveUser(userId)) {
            throw new ApiException(401, 40101, "登录已失效，请重新登录");
        }
        if (!profiles.activeTags(request.tagIds())) {
            throw ApiException.invalid("兴趣标签不存在或已停用");
        }
        profiles.replace(userId, request);
        return current(userId);
    }

    @Transactional(readOnly = true)
    public PublicProfile publicProfile(long viewerId, long userId) {
        if (userId <= 0) {
            throw ApiException.invalid("用户 ID 必须为正整数");
        }
        var profile = profiles.find(userId)
                .orElseThrow(() -> new ApiException(404, 40401, "用户不存在或不可用"));
        var counts = profiles.relationshipCounts(userId);
        var relationship = relationships.relationships(viewerId, List.of(userId)).get(userId);
        return new PublicProfile(profile.id(), profile.nickname(), profile.avatarUrl(), profile.bio(),
                profiles.interests(userId), counts.followingCount(), counts.followerCount(), counts.friendCount(),
                relationship.following(), relationship.followedBy(), relationship.mutual(), relationship.friend());
    }

    record CurrentProfile(String id, String username, String nickname, String avatarUrl, String role,
                          String bio, List<Interest> interests) {}
    record PublicProfile(String id, String nickname, String avatarUrl, String bio, List<Interest> interests,
                         long followingCount, long followerCount, long friendCount,
                         boolean following, boolean followedBy, boolean mutual, boolean friend) {}
}
