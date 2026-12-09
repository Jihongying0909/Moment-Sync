package com.momentsync.user;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.user.UserProfileService.CurrentProfile;
import com.momentsync.user.UserProfileService.PublicProfile;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.StrictJsonBody;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class UserProfileController {
    private final UserProfileService profiles;
    private final CurrentUserProvider currentUser;

    UserProfileController(UserProfileService profiles, CurrentUserProvider currentUser) {
        this.profiles = profiles;
        this.currentUser = currentUser;
    }

    @GetMapping("/api/users/me")
    ApiResponse<CurrentProfile> current() {
        return ApiResponse.success(profiles.current(currentUser.requireUserId()));
    }

    @PutMapping("/api/users/me/profile")
    ApiResponse<CurrentProfile> replace(@RequestBody StrictJsonBody requestBody) {
        var body = requestBody.value();
        return ApiResponse.success(profiles.replace(currentUser.requireUserId(), ProfileRequest.from(body)));
    }

    @GetMapping("/api/users/{id}/profile")
    ApiResponse<PublicProfile> publicProfile(@PathVariable long id) {
        return ApiResponse.success(profiles.publicProfile(currentUser.requireUserId(), id));
    }
}
