package com.momentsync.admin;

import com.momentsync.media.ImageReviewPreview;
import com.momentsync.moderation.ModeratedContent;
import com.momentsync.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminPostService {
    private final ModeratedContent posts;
    private final AdminAudit audit;

    private final AdminRepository admin;
    private final ImageReviewPreview preview;

    AdminPostService(ModeratedContent posts, AdminAudit audit, AdminRepository admin, ImageReviewPreview preview) {
        this.posts = posts;
        this.audit = audit;
        this.admin = admin;
        this.preview = preview;
    }

    AdminRepository.PostDetail detail(long id) {
        var post = admin.post(id);
        String resolvedCover = preview.forAdminDetail(post.imageUrl());
        var resolvedImages = post.imageUrls() == null ? java.util.List.<String>of()
                : post.imageUrls().stream().map(preview::forAdminDetail).toList();
        var resolvedMedia = post.media() == null ? java.util.List.<AdminRepository.MediaItem>of()
                : post.media().stream()
                        .map(m -> new AdminRepository.MediaItem(
                                m.mediaType(),
                                "IMAGE".equalsIgnoreCase(m.mediaType()) ? preview.forAdminDetail(m.url()) : m.url()))
                        .toList();
        return post.withResolvedMedia(resolvedCover, resolvedImages, resolvedMedia);
    }

    @Transactional
    AdminStatus updateStatus(long id, String status, long admin) {
        // 评论写入和举报处理锁定同一条印记。
        String previous = posts.lockPost(id).filter(value -> !"DELETED".equals(value))
                .orElseThrow(AdminPostService::notFound);
        if (!previous.equals(status)) {
            posts.updatePostStatus(id, status);
            audit.record(admin, "POST_STATUS", "POST", id, previous + " → " + status);
        }
        return new AdminStatus(id, status);
    }

    @Transactional
    AdminStatus delete(long id, long admin) {
        String previous = posts.lockPost(id).orElseThrow(AdminPostService::notFound);
        if (!"DELETED".equals(previous)) {
            posts.updatePostStatus(id, "DELETED");
            audit.record(admin, "POST_DELETE", "POST", id, previous + " → DELETED");
        }
        return new AdminStatus(id, "DELETED");
    }

    private static ApiException notFound() {
        return new ApiException(404, 40401, "印记不存在或已删除");
    }
}
