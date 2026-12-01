package com.momentsync.circle;

record CircleResponse(String id, String name, String description, String category, String coverUrl,
                      String ownerId, String ownerNickname, String status, long memberCount, boolean joined,
                      String memberRole, boolean canManage) {
}
