package com.momentsync.scenery;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import com.momentsync.web.StrictJsonBody;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/scenery/spots")
class AdminSceneryController {
    private final AdminSceneryService spots;
    private final CurrentUserProvider currentUser;

    AdminSceneryController(AdminSceneryService spots, CurrentUserProvider currentUser) {
        this.spots = spots;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<AdminScenerySpot>> list(@RequestParam(defaultValue = "") String keyword,
            @RequestParam(defaultValue = "") String campus, @RequestParam(defaultValue = "") String category,
            @RequestParam(defaultValue = "") String status,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam MultiValueMap<String, String> params) {
        if (params.values().stream().anyMatch(values -> values.size() > 1)) {
            throw ApiException.invalid("查询参数不能重复");
        }
        if (!campus.isBlank()) RequestValues.choice(campus, "校区", AdminScenerySpot.CAMPUSES);
        if (!category.isBlank()) RequestValues.choice(category, "分类", AdminScenerySpot.CATEGORIES);
        if (!status.isBlank()) AdminScenerySpot.validateStatus(status);
        return ApiResponse.success(spots.list(RequestValues.limited(keyword, "关键词", 100),
                campus.strip(), category.strip(), new PageRequest(page, pageSize)));
    }

    @PostMapping
    ApiResponse<AdminScenerySpot> create(@RequestBody StrictJsonBody body) {
        return ApiResponse.success(spots.create(AdminScenerySpot.from(body.value(), null), currentUser.requireUserId()));
    }

    @PutMapping("/{id}")
    ApiResponse<AdminScenerySpot> edit(@PathVariable long id, @RequestBody StrictJsonBody body) {
        return ApiResponse.success(spots.edit(RequestValues.positiveId(id), body.value(), currentUser.requireUserId()));
    }

    @DeleteMapping("/{id}")
    ApiResponse<Void> delete(@PathVariable long id) {
        spots.delete(RequestValues.positiveId(id), currentUser.requireUserId());
        return ApiResponse.success(null);
    }
}
