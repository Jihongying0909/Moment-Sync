package com.momentsync.user;

import com.momentsync.notification.NotificationCommand;
import com.momentsync.notification.NotificationService;
import com.momentsync.notification.NotificationType;
import com.momentsync.web.ApiException;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SocialService {
    private final SocialRepository social;
    private final UserLocks locks;
    private final NotificationService notifications;

    public SocialService(SocialRepository social, UserLocks locks, NotificationService notifications) {
        this.social = social;
        this.locks = locks;
        this.notifications = notifications;
    }

    @Transactional
    public void follow(long viewer, long target) {
        lockActivePair(viewer, target);
        if (social.follow(viewer, target) == 0) {
            return;
        }
        notifications.send(new NotificationCommand(target, viewer, NotificationType.FOLLOW, "USER", viewer, "有用户关注了你"));
    }

    @Transactional
    public void unfollow(long viewer, long target) {
        lockActivePair(viewer, target);
        social.unfollow(viewer, target);
    }

    @Transactional(readOnly = true)
    public PageResult<AuthorResponse> following(long user, PageRequest page) {
        requireActive(user);
        return social.users(user, "following", page);
    }

    @Transactional(readOnly = true)
    public PageResult<FollowerResponse> followers(long viewer, long user, PageRequest page) {
        requireActive(user);
        return social.followers(viewer, user, page);
    }

    @Transactional(readOnly = true)
    public PageResult<AuthorResponse> friends(long user, PageRequest page) {
        requireActive(user);
        return social.users(user, "friends", page);
    }

    @Transactional
    public FriendRequestResponse request(long sender, long receiver, String message) {
        if (message != null && message.codePointCount(0, message.length()) > 200) {
            throw ApiException.invalid("message 最多 200 个字符");
        }
        lockActivePair(sender, receiver);
        if (social.anyFriendship(sender, receiver)) {
            throw conflict("已是好友");
        }
        SocialRepository.RequestRow request;
        try {
            request = social.createRequest(sender, receiver, message);
        } catch (DuplicateKeyException exception) {
            throw conflict("双方已有待处理申请");
        }
        notifications.send(new NotificationCommand(receiver, sender, NotificationType.FRIEND_REQUEST, "FRIEND_REQUEST", request.id(), "收到好友申请"));
        return request.response();
    }

    @Transactional(readOnly = true)
    public PageResult<FriendRequestResponse> requests(long user, String direction, String status, PageRequest page) {
        requireActive(user);
        if (!"incoming".equals(direction) && !"outgoing".equals(direction)) {
            throw ApiException.invalid("direction 无效");
        }
        if (status != null && !java.util.Set.of("PENDING", "ACCEPTED", "REJECTED").contains(status)) {
            throw ApiException.invalid("status 无效");
        }
        return social.requests(user, "incoming".equals(direction), status, page);
    }

    @Transactional
    public FriendRequestResponse decide(long user, long requestId, String action) {
        if (requestId <= 0 || (!"ACCEPT".equals(action) && !"REJECT".equals(action))) {
            throw ApiException.invalid("申请 ID 或 action 无效");
        }
        var initial = social.request(requestId, false).orElseThrow(() -> new ApiException(404, 40401, "好友申请不存在"));
        if (initial.receiver() != user) {
            throw new ApiException(403, 40301, "仅接收者可审批");
        }
        lockActivePair(initial.sender(), initial.receiver());
        // A locking read after the user locks sees the committed status even under MySQL REPEATABLE READ.
        var current = social.request(requestId, true).orElseThrow(() -> new ApiException(404, 40401, "好友申请不存在"));
        String result = "ACCEPT".equals(action) ? "ACCEPTED" : "REJECTED";
        if (result.equals(current.status())) {
            return current.response();
        }
        if (!"PENDING".equals(current.status())) {
            throw conflict("好友申请状态冲突");
        }
        if ("ACCEPTED".equals(result)) {
            if (social.befriend(current.sender(), current.receiver()) != 2) {
                throw conflict("已存在好友关系，申请状态冲突");
            }
            notifications.send(new NotificationCommand(current.sender(), user, NotificationType.FRIEND_ACCEPTED,
                    "FRIEND_REQUEST", requestId, "好友申请已通过"));
        }
        social.decide(requestId, result);
        return social.request(requestId, true).orElseThrow().response();
    }

    @Transactional
    public void unfriend(long user, long friend) {
        if (user <= 0 || friend <= 0 || user == friend) {
            throw ApiException.invalid("用户 ID 无效或不能操作自己");
        }
        locks.lockPair(user, friend);
        if (!social.activeLocked(user)) {
            throw new ApiException(404, 40401, "用户不存在或不可用");
        }
        social.unfriend(user, friend);
    }

    private void lockActivePair(long first, long second) {
        if (first <= 0 || second <= 0 || first == second) {
            throw ApiException.invalid("用户 ID 无效或不能操作自己");
        }
        locks.lockPair(first, second);
        if (!social.activeLocked(first) || !social.activeLocked(second)) {
            throw new ApiException(404, 40401, "用户不存在或不可用");
        }
    }

    private void requireActive(long user) {
        if (user <= 0) {
            throw ApiException.invalid("用户 ID 必须为正整数");
        }
        if (!social.active(user)) {
            throw new ApiException(404, 40401, "用户不存在或不可用");
        }
    }

    private static ApiException conflict(String message) {
        return new ApiException(409, 40901, message);
    }
}
