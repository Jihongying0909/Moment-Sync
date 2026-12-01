package com.momentsync.circle;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CircleService {
    private final CircleRepository circles;

    CircleService(CircleRepository circles) {
        this.circles = circles;
    }

    public boolean isActive(long circleId) {
        return circles.isActive(CommunityQuery.positiveId(circleId));
    }

    PageResult<CircleResponse> list(long userId, String keyword, Boolean joined, PageRequest page) {
        return circles.list(userId, CommunityQuery.containsPattern(keyword), joined, page);
    }

}
