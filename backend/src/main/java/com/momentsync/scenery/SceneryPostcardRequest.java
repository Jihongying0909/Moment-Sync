package com.momentsync.scenery;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.memory.Inputs;
import com.momentsync.web.ApiException;

import java.util.*;

record SceneryPostcardRequest(
        long spotId, String imageUrl, String blessingText, String templateCode, String visibility) {
    static SceneryPostcardRequest from(JsonNode body) {
        Inputs.object(body);
        long spot = Inputs.id(Inputs.text(body, "spotId", 19, true));
        String image = Inputs.text(body, "imageUrl", 2000, true);
        String blessing = Objects.toString(Inputs.text(body, "blessingText", 120, false), "");
        String template =
                Objects.toString(Inputs.text(body, "templateCode", 32, false), "VERTICAL_STAMP_34");
        if (!template.equals("VERTICAL_STAMP_34")) throw ApiException.invalid("未知明信片模板");
        String visibility = Objects.toString(Inputs.text(body, "visibility", 16, false), "PUBLIC");
        if (!Set.of("PUBLIC", "PRIVATE").contains(visibility))
            throw ApiException.invalid("未知明信片可见范围");
        return new SceneryPostcardRequest(spot, image, blessing, template, visibility);
    }
}
