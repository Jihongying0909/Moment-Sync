package com.momentsync.chat;

import com.momentsync.web.AuthorResponse;

public record ChatMember(AuthorResponse user, String role, boolean active) {}
