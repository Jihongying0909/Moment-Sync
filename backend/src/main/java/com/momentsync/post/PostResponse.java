package com.momentsync.post;

import com.momentsync.web.AuthorResponse;

import java.util.List;

public record PostResponse(
        String id,
        String title,
        String content,
        AuthorResponse author,
        String imageUrl,
        String mood,
        String campusLocation,
        List<Tag> tags,
        long commentCount,
        String createdAt,
        double ratingAvg,
        int ratingCount,
        long reactionCount,
        String eventDate,
        String circleId,
        List<Media> media,
        String visibility,
        String unlockAt,
        int myRating,
        List<String> reactions,
        boolean canEdit,
        boolean canDelete,
        String scenerySpotId,
        String scenerySpotName, long likeCount) {
    public record Tag(String id, String name) {}

    public record Media(String type, String url, int sortOrder) {}

    public PostResponse(
            String id,
            String title,
            String content,
            AuthorResponse author,
            String imageUrl,
            String mood,
            String campusLocation,
            List<Tag> tags,
            long commentCount,
            String createdAt,
            double ratingAvg,
            int ratingCount,
            long reactionCount,
            String eventDate,
            String circleId) {
        this(
                id,
                title,
                content,
                author,
                imageUrl,
                mood,
                campusLocation,
                tags,
                commentCount,
                createdAt,
                ratingAvg,
                ratingCount,
                reactionCount,
                eventDate,
                circleId,
                List.of(),
                "PUBLIC",
                null,
                0,
                List.of(),
                false,
                false,
                null,
                null, 0);
    }
}
