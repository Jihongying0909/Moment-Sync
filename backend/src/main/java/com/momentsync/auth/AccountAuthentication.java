package com.momentsync.auth;

import java.util.List;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

@Component
public class AccountAuthentication {
    private final ActiveAccounts accounts;

    AccountAuthentication(ActiveAccounts accounts) {
        this.accounts = accounts;
    }

    /** Rechecks account state and credentials after the caller validates the JWT with JwtDecoder. */
    public JwtAuthenticationToken authenticate(Jwt jwt) {
        long userId;
        try {
            userId = Long.parseLong(jwt.getSubject());
        } catch (NumberFormatException exception) {
            throw invalidAccount();
        }
        if (userId <= 0) {
            throw invalidAccount();
        }

        ActiveAccounts.AccountState account = accounts.findState(userId)
                .orElseThrow(AccountAuthentication::invalidAccount);
        if ("DISABLED".equals(account.status())) {
            throw new org.springframework.security.authentication.DisabledException("当前账号已被禁用");
        }
        if (!"ACTIVE".equals(account.status()) || credentialVersion(jwt) != account.credentialVersion()) {
            throw invalidAccount();
        }
        String role = account.role();
        SimpleGrantedAuthority authority = switch (role) {
            case "USER" -> new SimpleGrantedAuthority("ROLE_USER");
            case "ADMIN" -> new SimpleGrantedAuthority("ROLE_ADMIN");
            default -> throw invalidAccount();
        };
        return new JwtAuthenticationToken(jwt, List.of(authority), Long.toString(userId));
    }

    private static long credentialVersion(Jwt jwt) {
        Object version = jwt.getClaims().get("credential_version");
        if (version == null && !jwt.hasClaim("credential_version")) {
            return 0;
        }
        if (!(version instanceof Number)) {
            throw invalidAccount();
        }
        try {
            long parsed = Long.parseLong(version.toString());
            if (parsed < 0) {
                throw invalidAccount();
            }
            return parsed;
        } catch (NumberFormatException exception) {
            throw invalidAccount();
        }
    }

    private static InvalidBearerTokenException invalidAccount() {
        return new InvalidBearerTokenException("Account is unavailable");
    }
}
