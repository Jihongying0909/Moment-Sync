package com.momentsync.circle;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CircleService {
    private final CircleRepository circles;
    private final CirclePosts posts;

    CircleService(CircleRepository circles, CirclePosts posts) {
        this.circles = circles;
        this.posts = posts;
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

    private static ApiException notFound() {
        return new ApiException(404, 40401, "圈子不存在或已暂停");
    }
}
