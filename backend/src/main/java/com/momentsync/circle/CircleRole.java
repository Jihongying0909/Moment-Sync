package com.momentsync.circle;

enum CircleRole {
    OWNER, MANAGER, MEMBER;

    static boolean canManage(String role) {
        return OWNER.name().equals(role) || MANAGER.name().equals(role);
    }
}
