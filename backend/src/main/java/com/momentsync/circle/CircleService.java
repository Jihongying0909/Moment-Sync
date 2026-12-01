package com.momentsync.circle;

import com.momentsync.moderation.ContentPolicy;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CircleService {
    private final CircleRepository circles;
    private final CirclePosts posts;
    private final ContentPolicy contentPolicy;

    CircleService(CircleRepository circles, CirclePosts posts, ContentPolicy contentPolicy) {
        this.circles = circles;
        this.posts = posts;
        this.contentPolicy = contentPolicy;
    }

    public boolean isActive(long circleId) {
        return circles.isActive(CommunityQuery.positiveId(circleId));
    }

    PageResult<CircleResponse> list(long userId, String keyword, Boolean joined, PageRequest page) {
        return circles.list(userId, CommunityQuery.containsPattern(keyword), joined, page);
    }

    CircleResponse.Detail detail(long circleId, long userId, PageRequest page) {
        var circle = summary(circleId, userId);
        return new CircleResponse.Detail(circle, posts.list(circleId, userId, page));
    }

    private CircleResponse summary(long circleId, long userId) {
        return circles.find(CommunityQuery.positiveId(circleId), userId).orElseThrow(CircleService::notFound);
    }

    @Transactional
    CircleResponse create(long userId, CircleInput input) {
        checkContent(input);
        long circleId;
        try {
            circleId = circles.create(userId, input);
        } catch (DuplicateKeyException error) {
            throw new ApiException(409, 40901, "圈子名称已存在");
        }
        circles.addMember(circleId, userId, CircleRole.OWNER.name());
        return summary(circleId, userId);
    }

    private void checkContent(CircleInput input) {
        contentPolicy.check(input.name());
        contentPolicy.check(input.description());
        contentPolicy.check(input.category());
    }

    private static ApiException notFound() {
        return new ApiException(404, 40401, "圈子不存在或已暂停");
    }
}
