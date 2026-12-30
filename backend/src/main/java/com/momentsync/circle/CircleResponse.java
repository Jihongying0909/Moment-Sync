package com.momentsync.circle;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageResult;

record CircleResponse(String id, String name, String description, String category, String coverUrl,
                      String ownerId, String ownerNickname, String status, long memberCount, boolean joined,
                      String memberRole, boolean canManage, long postCount, List<AuthorResponse> memberAvatars,
                      List<String> recentPhotos) {
    record Detail(@JsonUnwrapped CircleResponse circle, List<Post> posts, long total, int page, int pageSize) {
        Detail(CircleResponse circle, PageResult<Post> page) {
            this(circle, page.items(), page.total(), page.page(), page.pageSize());
        }
    }

    record Post(String id, String title, String content, AuthorResponse author, String createdAt, boolean pinned,
                String coverUrl) {}
    record Pin(String circleId, String postId, boolean pinned) {}
    record Removal(String circleId, String postId, boolean removed) {}

    record Membership(String circleId, boolean joined, String memberRole) {
        Membership(long id, String role) {
            this(Long.toString(id), role != null, role);
        }
    }
}
