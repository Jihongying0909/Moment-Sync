package com.momentsync.comment;

import com.momentsync.web.AuthorResponse;
import java.util.List;

record CommentResponse(String id, String postId, AuthorResponse author, String content, String createdAt,
                       String parentId, String replyToUserId, String replyToName, List<String> imageUrls) {}
