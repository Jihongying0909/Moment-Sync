package com.momentsync.user;

public record Relationship(boolean following, boolean followedBy, boolean friend) {
    public boolean mutual() {
        return following && followedBy;
    }
}
