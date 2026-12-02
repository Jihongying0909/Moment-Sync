package com.momentsync.admin;

import com.momentsync.moderation.ModeratedContent;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminComments {
    private final AdminCommentRepository comments;

    private final ModeratedContent content;
    private final AdminAudit audit;

    AdminComments(AdminCommentRepository comments, ModeratedContent content, AdminAudit audit) {
        this.comments = comments;
        this.content = content;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<AdminCommentRepository.Row> list(String keyword, Long postId, Long authorId, PageRequest page) {
        return comments.list(keyword, postId, authorId, page);
    }

    @Transactional
    AdminStatus delete(long id, long admin) {
        var previous = content.lockComment(id).orElseThrow(() -> new ApiException(404, 40401, "评论不存在"));
        if (!"DELETED".equals(previous)) {
            content.deleteComment(id);
            audit.record(admin, "COMMENT_DELETE", "COMMENT", id, previous + " → DELETED");
        }
        return new AdminStatus(id, "DELETED");
    }

}
