package com.momentsync.circle;

import java.util.Optional;

import com.momentsync.moderation.ContentPolicy;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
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

    public Optional<String> activeMemberRole(long circleId, long userId) {
        return circles.activeMemberRole(CommunityQuery.positiveId(circleId), CommunityQuery.positiveId(userId));
    }

    public void checkManager(long circleId, long userId) {
        if (!isActive(circleId)) throw notFound();
        if (activeMemberRole(circleId, userId).filter(CircleRole::canManage).isEmpty()) {
            throw new ApiException(403, 40301, "需要圈主或圈管理员权限");
        }
    }

    /** 在印记发布或编辑的写事务中先锁圈子和成员，再锁印记。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void requireActiveMember(long circleId, long userId) {
        lockActive(circleId);
        if (circles.lockMemberRole(circleId, userId).isEmpty()) {
            throw new ApiException(403, 40301, "仅圈子成员可以关联印记");
        }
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

    @Transactional
    CircleResponse edit(long circleId, long userId, CircleInput input) {
        requireManager(circleId, userId);
        checkContent(input);
        try {
            circles.edit(circleId, input);
        } catch (DuplicateKeyException error) {
            throw new ApiException(409, 40901, "圈子名称已存在");
        }
        return summary(circleId, userId);
    }

    @Transactional
    CircleResponse.Membership join(long circleId, long userId) {
        lockActive(circleId);
        String role = circles.lockMemberRole(circleId, userId).orElseGet(() -> {
            circles.addMember(circleId, userId, CircleRole.MEMBER.name());
            return CircleRole.MEMBER.name();
        });
        return new CircleResponse.Membership(circleId, role);
    }

    @Transactional
    CircleResponse.Membership leave(long circleId, long userId) {
        var circle = circles.lock(CommunityQuery.positiveId(circleId)).orElseThrow(CircleService::notFound);
        if (circle.ownerId() == userId) {
            throw new ApiException(409, 40901, "圈主不能退出圈子");
        }
        circles.removeMember(circleId, userId);
        return new CircleResponse.Membership(circleId, null);
    }

    @Transactional
    void dissolve(long circleId, long userId) {
        var circle = circles.lock(CommunityQuery.positiveId(circleId)).filter(CircleRepository.CircleState::active)
                .orElseThrow(CircleService::notFound);
        if (circle.ownerId() != userId) {
            throw new ApiException(403, 40301, "仅圈主可以解散圈子");
        }
        circles.archive(circleId);
    }

    @Transactional
    CircleResponse.Pin pin(long circleId, long postId, long userId, boolean pinned) {
        requireManager(circleId, userId);
        posts.requireReadableForUpdate(circleId, CommunityQuery.positiveId(postId), userId);
        posts.pin(postId, pinned);
        return new CircleResponse.Pin(Long.toString(circleId), Long.toString(postId), pinned);
    }

    @Transactional
    CircleResponse.Removal remove(long circleId, long postId, long userId) {
        requireManager(circleId, userId);
        posts.requireReadableForUpdate(circleId, CommunityQuery.positiveId(postId), userId);
        posts.remove(postId);
        return new CircleResponse.Removal(Long.toString(circleId), Long.toString(postId), true);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void removeReportedPost(long circleId, long postId, long userId) {
        remove(circleId, postId, userId);
    }

    private void lockActive(long circleId) {
        circles.lock(CommunityQuery.positiveId(circleId)).filter(CircleRepository.CircleState::active)
                .orElseThrow(CircleService::notFound);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void requireManager(long circleId, long userId) {
        lockActive(circleId);
        if (circles.lockMemberRole(circleId, userId).filter(CircleRole::canManage).isEmpty()) {
            throw new ApiException(403, 40301, "需要圈主或圈管理员权限");
        }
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
