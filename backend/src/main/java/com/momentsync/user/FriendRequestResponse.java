package com.momentsync.user;

public record FriendRequestResponse(String id, String senderId, String receiverId, String message,
                                    String status, String createdAt, String updatedAt, String senderName, String senderAvatar) {
    FriendRequestResponse(String id, String senderId, String receiverId, String message,
                          String status, String createdAt, String updatedAt) {
        this(id, senderId, receiverId, message, status, createdAt, updatedAt, null, null);
    }
}
