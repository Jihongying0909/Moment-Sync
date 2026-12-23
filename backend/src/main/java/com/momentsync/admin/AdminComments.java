package com.momentsync.admin;

import com.momentsync.media.MediaAssets;
import com.momentsync.moderation.ModeratedContent;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminComments {
    private final AdminCommentRepository comments;

    private final ModeratedContent content;
    private final AdminAudit audit;
    private final MediaAssets media;

    AdminComments(AdminCommentRepository comments, ModeratedContent content, AdminAudit audit, MediaAssets media) {
        this.comments = comments;
        this.content = content;
        this.audit = audit;
        this.media = media;
    }

    @Transactional(readOnly = true)
    PageResult<AdminCommentRepository.Row> list(String keyword, Long postId, Long authorId, PageRequest page,
            long admin) {
        var result = comments.list(keyword, postId, authorId, page);
        var issuer = media.issuer(admin);
        return new PageResult<>(result.items().stream().map(row -> row.withImageUrls(
                preview(row.imageUrls(), issuer, row.id()))).toList(),
                result.total(), result.page(), result.pageSize());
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

    private static List<String> preview(List<String> sources, MediaAssets.TicketIssuer issuer, String commentId) {
        if (sources == null || sources.isEmpty()) return List.of();
        long id = Long.parseLong(commentId);
        return sources.stream().map(source -> issuer.url(source, "R", id)).toList();
    }
}
