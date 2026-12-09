package com.momentsync.scenery;

record AdminSceneryPostcard(
        String id,
        String userId,
        String authorNickname,
        String spotId,
        String spotName,
        String campus,
        String imageUrl,
        String blessingText,
        String templateCode,
        String visibility,
        String status,
        String createdAt) {}
