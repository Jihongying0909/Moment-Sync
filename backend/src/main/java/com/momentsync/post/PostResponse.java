package com.momentsync.post;

import com.momentsync.web.AuthorResponse;
import java.util.List;

public record PostResponse(String id, String title, String content, AuthorResponse author, String imageUrl,
                    String mood, String campusLocation, List<Tag> tags, long commentCount, String createdAt, double ratingAvg, int ratingCount, long reactionCount, String eventDate, String circleId) {
    public record Tag(String id, String name) {}
}
