package com.momentsync.user;

public record FriendRequestResponse(String id, String senderId, String receiverId, String message,
                                    String status, String createdAt, String updatedAt) {}
