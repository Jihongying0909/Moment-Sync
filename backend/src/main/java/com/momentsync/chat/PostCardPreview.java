package com.momentsync.chat;

import com.momentsync.web.AuthorResponse;

public record PostCardPreview(
        String id,
        String title,
        String imageUrl,
        AuthorResponse author,
        String excerpt,
        String campusLocation,
        String mood,
        int mediaCount) {
    public PostCardPreview(String id, String title, String imageUrl, AuthorResponse author) {
        this(id, title, imageUrl, author, null, null, null, imageUrl == null ? 0 : 1);
    }
}
