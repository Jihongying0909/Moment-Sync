package com.momentsync.auth;

import java.nio.charset.StandardCharsets;

import com.momentsync.web.ApiException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AccountService {
    private final AccountRepository repository;
    private final BCryptPasswordEncoder passwords;
    private final JwtTokenService tokens;
    private final ActiveAccounts accounts;

    AccountService(AccountRepository repository, BCryptPasswordEncoder passwords, JwtTokenService tokens, ActiveAccounts accounts) {
        this.repository = repository;
        this.passwords = passwords;
        this.tokens = tokens;
        this.accounts = accounts;
    }

    @Transactional
    public LoginResponse register(String username, String password, String nickname) {
        String normalizedUsername = requiredText(username, "username", 50);
        String normalizedNickname = requiredText(nickname, "nickname", 50);
        validatePassword(password, true);
        long id = repository.create(normalizedUsername, passwords.encode(password), normalizedNickname);
        return new LoginResponse(tokens.issue(id), accounts.findProfile(id).orElseThrow());
    }

    @Transactional
    public void changePassword(long userId, String oldPassword, String newPassword) {
        validatePassword(oldPassword, false);
        validatePassword(newPassword, true);
        String oldHash = repository.activePasswordHash(userId)
                .orElseThrow(() -> new ApiException(401, 40101, "登录已失效，请重新登录"));
        if (!passwords.matches(oldPassword, oldHash)) {
            throw new ApiException(401, 40101, "原密码不正确");
        }
        int updated = repository.changePassword(userId, oldHash, passwords.encode(newPassword));
        if (updated != 1) {
            throw new ApiException(409, 40901, "账号凭据已变化，请重新登录后重试");
        }
    }

    private static void validatePassword(String password, boolean newPassword) {
        if (password == null || password.isBlank()
                || (newPassword && password.codePointCount(0, password.length()) < 8)
                || password.getBytes(StandardCharsets.UTF_8).length > LoginService.BCRYPT_MAX_PASSWORD_BYTES) {
            throw ApiException.invalid(newPassword ? "新密码至少 8 个字符，最多 72 个 UTF-8 字节" : "原密码不能为空且最多 72 个 UTF-8 字节");
        }
    }

    private static String requiredText(String value, String field, int limit) {
        String normalized = value == null ? "" : value.strip();
        if (normalized.isBlank() || normalized.codePointCount(0, normalized.length()) > limit) {
            throw ApiException.invalid(field + " 不能为空且最多 " + limit + " 个字符");
        }
        return normalized;
    }
}
