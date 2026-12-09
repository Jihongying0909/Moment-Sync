package com.momentsync.auth;

import com.momentsync.web.ApiResponse;
import com.momentsync.web.StrictJsonBody;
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
    ApiResponse<LoginResponse> login(@RequestBody StrictJsonBody request) {
        var body = request.value();
        return ApiResponse.success(login.login(body.path("username").textValue(), body.path("password").textValue()));
    }

    @PostMapping("/api/admin/auth/login")
    ApiResponse<LoginResponse> adminLogin(@RequestBody StrictJsonBody request) {
        var body = request.value();
        return ApiResponse.success(login.adminLogin(body.path("username").textValue(), body.path("password").textValue()));
    }
}
