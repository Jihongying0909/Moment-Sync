package com.momentsync.scenery;

public record SceneryPostcardResponse(
        String id,
        String spotId,
        String spotName,
        String campus,
        String stampLabel,
        String imageUrl,
        String blessingText,
        String templateCode,
        String visibility,
        String status,
        String createdAt) {}
