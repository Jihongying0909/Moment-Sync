package com.momentsync.moderation;

import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/sensitive-words")
class SensitiveWordController {
    private final SensitiveWords words;

    SensitiveWordController(SensitiveWords words) {
        this.words = words;
    }

    @GetMapping
    ApiResponse<PageResult<SensitiveWords.Word>> list(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return ApiResponse.success(words.list(new PageRequest(page, pageSize)));
    }
}
