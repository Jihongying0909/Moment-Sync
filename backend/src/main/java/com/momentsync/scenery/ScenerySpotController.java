package com.momentsync.scenery;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.memory.Inputs;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/scenery/spots")
class ScenerySpotController {
    private final CurrentUserProvider users;
    private final ScenerySpots spots;
    private final SceneryFeed feed;
    private final SceneryWishes wishes;

    ScenerySpotController(CurrentUserProvider users, ScenerySpots spots, SceneryFeed feed, SceneryWishes wishes) {
        this.users = users;
        this.spots = spots;
        this.feed = feed;
        this.wishes = wishes;
    }

    @GetMapping
    ApiResponse<?> list(@RequestParam(required = false) String campus,
                        @RequestParam(required = false) String category,
                        @RequestParam(required = false) Integer month,
                        @RequestParam(defaultValue = "false") boolean inSeasonOnly) {
        return ApiResponse.success(spots.list(users.requireUserId(), campus, category, month, inSeasonOnly));
    }

    @GetMapping("/{spotId}")
    ApiResponse<?> detail(@PathVariable String spotId) {
        return ApiResponse.success(spots.detail(users.requireUserId(), Inputs.id(spotId)));
    }

    @GetMapping("/{spotId}/feed")
    ApiResponse<?> feed(@PathVariable String spotId, @RequestParam(defaultValue = "public") String scope,
                        @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "12") int size) {
        return ApiResponse.success(feed.page(users.requireUserId(), Inputs.id(spotId), scope, new PageRequest(page, size)));
    }

    @PostMapping("/{spotId}/wish")
    ApiResponse<?> wish(@PathVariable String spotId, @RequestBody(required = false) JsonNode body) {
        long viewer = users.requireUserId();
        Integer month = null;
        if (body != null && Inputs.object(body).hasNonNull("targetMonth")) {
            month = ScenerySpots.validMonth(Inputs.integer(body, "targetMonth", 0, 12));
        }
        return ApiResponse.success(wishes.set(viewer, Inputs.id(spotId), month));
    }

    @DeleteMapping("/{spotId}/wish")
    ApiResponse<?> removeWish(@PathVariable String spotId) {
        return ApiResponse.success(wishes.remove(users.requireUserId(), Inputs.id(spotId)));
    }
}
