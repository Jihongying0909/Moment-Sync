package com.momentsync.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/agent/scenery")
class SceneryBlessingController {
    private final SceneryBlessingService service;

    SceneryBlessingController(SceneryBlessingService service) {
        this.service = service;
    }

    @PostMapping("/blessing")
    ApiResponse<SceneryBlessingService.BlessingResult> blessing(@RequestBody JsonNode body) {
        return ApiResponse.success(service.blessing(body));
    }
}
