package com.momentsync.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/agent/scenery")
class ScenerySeasonController {
    private final ScenerySeasonService service;

    ScenerySeasonController(ScenerySeasonService service) {
        this.service = service;
    }

    @PostMapping("/season-recommend")
    ApiResponse<ScenerySeasonService.SeasonResult> seasonRecommend(@RequestBody JsonNode body) {
        return ApiResponse.success(service.recommend(body));
    }
}
