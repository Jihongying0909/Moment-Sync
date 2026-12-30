package com.momentsync.admin;

import com.momentsync.media.ImageReviewPreview;
import com.momentsync.user.UserLocks;
import com.momentsync.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminAccountService {
    private final AdminRepository accounts;
    private final AdminAudit audit;
    private final UserLocks users;
    private final ImageReviewPreview preview;

    AdminAccountService(AdminRepository accounts, AdminAudit audit, UserLocks users, ImageReviewPreview preview) {
        this.accounts = accounts;
        this.audit = audit;
        this.users = users;
        this.preview = preview;
    }

    @Transactional(readOnly = true)
    AdminRepository.UserDetail detail(long id) {
        var detail = accounts.userDetail(id);
        String avatar = detail.avatarUrl() == null ? null : preview.forAdminDetail(detail.avatarUrl());
        var posts = detail.recentPosts().stream()
                .map(p -> p.withImageUrl(p.imageUrl() == null ? null : preview.forAdminDetail(p.imageUrl())))
                .toList();
        return detail.withResolvedMedia(avatar, posts);
    }

    @Transactional
    AdminStatus updateStatus(long id, String status, long admin) {
        users.lockPair(id, admin);
        String previous = accounts.lockOrdinaryUserStatus(id)
                .orElseThrow(() -> new ApiException(404, 40401, "普通账号不存在"));
        if (!previous.equals(status)) {
            accounts.updateUserStatus(id, status);
            audit.record(admin, "USER_STATUS", "USER", id, previous + " → " + status);
        }
        return new AdminStatus(id, status);
    }
}
