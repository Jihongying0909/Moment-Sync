package com.momentsync.comment;

import com.momentsync.auth.ActiveAccounts;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.notification.*;
import com.momentsync.post.PostRepository;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class CommentService {
    private final PostRepository posts;
    private final CommentRepository comments;
    private final ActiveAccounts accounts;
    private final ContentPolicy policy;

    private final JdbcTemplate jdbc;
    private final NotificationService notifications;

    CommentService(PostRepository posts, CommentRepository comments, ActiveAccounts accounts, ContentPolicy policy, JdbcTemplate jdbc, NotificationService notifications) {
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.posts = posts;
        this.comments = comments;
        this.accounts = accounts;
        this.policy = policy;
    }

    @Transactional(readOnly = true)
    PageResult<CommentResponse> list(long postId, long userId, int page, int pageSize) {
        validatePostId(postId);
        var pagination = new PageRequest(page, pageSize);
        posts.visibleAuthor(postId,userId,false);
        return comments.list(postId, pagination);
    }

    @Transactional
    CommentResponse publish(long postId, long userId, String content, Long parentId) {
        validatePostId(postId);
        String cleaned = content == null ? "" : content.strip();
        if (cleaned.replaceAll("[\\p{Z}\\s\\p{Cf}]+", "").isEmpty() || cleaned.length() > 500) {
            throw ApiException.invalid("评论须为 1–500 个字符，不能只有空白");
        }
        policy.check(cleaned);
        accounts.requireActive(userId);
        // 与管理下架在同一印记行上串行，避免校验后对已下架内容插入评论。
        long recipient = posts.visibleAuthor(postId,userId,true);
        if (parentId != null) {
            var parent = jdbc.queryForList("SELECT user_id FROM comment WHERE id=? AND post_id=? "
                    + "AND status='PUBLISHED' AND parent_id IS NULL FOR UPDATE",Long.class,parentId,postId);
            if (parent.isEmpty()) throw ApiException.invalid("只能回复同一印记的有效一级评论");
            recipient = parent.get(0);
        }
        var result = comments.insert(postId,userId,cleaned,parentId);
        notifications.send(new NotificationCommand(recipient,userId,parentId == null ? NotificationType.COMMENT : NotificationType.REPLY,
                "COMMENT",Long.parseLong(result.id()),parentId == null ? "印记收到评论" : "评论收到回复"));
        return result;
    }

    @Transactional
    void delete(long id, long viewer) {
        var postIds = jdbc.queryForList("SELECT post_id FROM comment WHERE id=? AND user_id=?",Long.class,id,viewer);
        if (postIds.isEmpty()) throw new ApiException(404,40401,"评论不存在");
        posts.visibleAuthor(postIds.get(0),viewer,true);
        jdbc.update("UPDATE comment SET status='DELETED' WHERE id=? AND user_id=?",id,viewer);
    }

    private void validatePostId(long id) {
        if (id <= 0) {
            throw ApiException.invalid("印记 ID 必须为正整数");
        }
    }
}
