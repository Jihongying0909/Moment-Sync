package com.momentsync.chat;

import java.time.Instant;
import com.momentsync.auth.AccountAuthentication;
import com.momentsync.web.ApiException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Component;

@Component
class ChatSocketAuthentication {
    private final JwtDecoder decoder;
    private final AccountAuthentication accounts;

    ChatSocketAuthentication(JwtDecoder decoder, AccountAuthentication accounts) {
        this.decoder = decoder;
        this.accounts = accounts;
    }

    Identity authenticate(String token) {
        try {
            var jwt = decoder.decode(token);
            var account = accounts.authenticate(jwt);
            return new Identity(Long.parseLong(account.getName()), token, jwt.getExpiresAt());
        } catch (DisabledException exception) {
            throw new ApiException(403, 40302, "当前账号已被禁用");
        } catch (JwtException | AuthenticationException | IllegalArgumentException exception) {
            throw new ApiException(401, 40101, "登录已失效，请重新登录");
        }
    }

    record Identity(long userId, String token, Instant expiresAt) {}
}
