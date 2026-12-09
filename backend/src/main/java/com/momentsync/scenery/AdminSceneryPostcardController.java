package com.momentsync.scenery;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import com.momentsync.web.StrictJsonBody;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/scenery/postcards")
class AdminSceneryPostcardController {
    private final AdminSceneryPostcardService postcards;
    private final CurrentUserProvider currentUser;

    AdminSceneryPostcardController(AdminSceneryPostcardService postcards, CurrentUserProvider currentUser) {
        this.postcards = postcards;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<AdminSceneryPostcard>> list(
            @RequestParam(defaultValue = "") String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam MultiValueMap<String, String> params) {
        if (params.values().stream().anyMatch(values -> values.size() > 1)) {
            throw ApiException.invalid("查询参数不能重复");
        }
        return ApiResponse.success(postcards.list(RequestValues.limited(status, "status", 16),
                new PageRequest(page, pageSize)));
    }

    @PatchMapping("/{id}/status")
    ApiResponse<AdminSceneryPostcard> review(@PathVariable long id, @RequestBody StrictJsonBody body) {
        String status = RequestValues.text(body.value(), "status", 16, true);
        return ApiResponse.success(postcards.review(RequestValues.positiveId(id), status,
                currentUser.requireUserId()));
    }
}
