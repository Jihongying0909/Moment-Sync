package com.momentsync.chat;

import com.momentsync.web.AuthorResponse;

public record PostCardPreview(String id, String title, String imageUrl, AuthorResponse author) {}
