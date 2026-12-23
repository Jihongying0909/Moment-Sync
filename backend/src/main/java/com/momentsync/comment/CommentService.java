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
    private final com.momentsync.media.MediaAssets media;

    CommentService(PostRepository posts, CommentRepository comments, ActiveAccounts accounts, ContentPolicy policy, JdbcTemplate jdbc, NotificationService notifications, com.momentsync.media.MediaAssets media) {
        this.media = media;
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
        return comments.list(postId, userId, pagination);
    }

    @Transactional
    CommentResponse publish(long postId, long userId, String content, Long parentId, java.util.List<String> imageUrls) {
        validatePostId(postId);
        String cleaned = content == null ? "" : content.strip();
        var images = imageUrls == null ? java.util.List.<String>of() : imageUrls;
        if (images.size() > 3 || images.stream().anyMatch(url -> url == null || url.isBlank() || url.length() > 2000)) {
            throw ApiException.invalid("评论最多附带 3 张本站上传的图片");
        }
        if ((cleaned.replaceAll("[\\p{Z}\\s\\p{Cf}]+", "").isEmpty() && images.isEmpty()) || cleaned.length() > 500) {
            throw ApiException.invalid("请填写 1–500 个字符或添加图片");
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
        if (!images.isEmpty()) comments.requireImageColumn();
        var sources = images.stream().distinct().map(url -> media.authorizeReference(url,userId,"IMAGE",true,null)).toList();
        var result = comments.insert(postId,userId,cleaned,parentId,sources);
        // 通知类型区分评论和回复，点击目标统一为客户端已有的印记详情页。
        notifications.send(new NotificationCommand(recipient, userId,
                parentId == null ? NotificationType.COMMENT : NotificationType.REPLY,
                "POST", postId, parentId == null ? "印记收到评论" : "评论收到回复"));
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
