package com.momentsync.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.StrictJsonBody;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AccountController {
    private final AccountService accounts;
    private final CurrentUserProvider currentUser;

    AccountController(AccountService accounts, CurrentUserProvider currentUser) {
        this.accounts = accounts;
        this.currentUser = currentUser;
    }

    @PostMapping("/api/auth/register")
    ApiResponse<LoginResponse> register(@RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        String username = text(body, "username");
        String password = text(body, "password");
        String nickname = text(body, "nickname");
        return ApiResponse.success(accounts.register(username, password, nickname));
    }

    @PutMapping("/api/users/me/password")
    ApiResponse<Void> changePassword(@RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        accounts.changePassword(currentUser.requireUserId(), text(body, "oldPassword"), text(body, "newPassword"));
        return ApiResponse.success(null);
    }

    private static String text(JsonNode body, String field) {
        if (body == null || !body.isObject()) {
            throw ApiException.invalid("请求体必须为 JSON 对象");
        }
        JsonNode value = body.get(field);
        if (value == null || !value.isTextual()) {
            throw ApiException.invalid(field + " 必须为字符串");
        }
        return value.textValue();
    }
}
