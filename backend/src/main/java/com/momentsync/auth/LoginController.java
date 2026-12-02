package com.momentsync.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.web.ApiResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class LoginController {
    private final LoginService login;

    LoginController(LoginService login) {
        this.login = login;
    }

    @PostMapping("/api/auth/login")
    ApiResponse<LoginResponse> login(@RequestBody LoginRequest request) {
        return ApiResponse.success(login.login(request.usernameText(), request.passwordText()));
    }

    @PostMapping("/api/admin/auth/login")
    ApiResponse<LoginResponse> adminLogin(@RequestBody LoginRequest request) {
        return ApiResponse.success(login.adminLogin(request.usernameText(), request.passwordText()));
    }

    record LoginRequest(JsonNode username, JsonNode password) {
        String usernameText() {
            return text(username);
        }

        String passwordText() {
            return text(password);
        }

        private static String text(JsonNode value) {
            return value == null ? null : value.textValue();
        }
    }
}
