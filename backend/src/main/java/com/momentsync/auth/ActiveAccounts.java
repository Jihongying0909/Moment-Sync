package com.momentsync.auth;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;

import com.momentsync.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class ActiveAccounts {
    static final String UNINITIALIZED_PASSWORD = "{BCrypt}REPLACE_BEFORE_LOGIN";
    private static final String PROFILE_COLUMNS = "id, username, nickname, avatar_url, role";

    private final JdbcClient jdbc;

    ActiveAccounts(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<AccountState> findState(long userId) {
        return jdbc.sql("SELECT role, status, credential_version FROM `user` WHERE id = :id")
                .param("id", userId)
                .query((rs, row) -> new AccountState(rs.getString("role"), rs.getString("status"), rs.getLong("credential_version")))
                .optional();
    }

    record AccountState(String role, String status, long credentialVersion) {}

    Optional<String> findRole(long userId) {
        return jdbc.sql("SELECT role FROM `user` WHERE id = :id AND status = 'ACTIVE'")
                .param("id", userId)
                .query(String.class)
                .optional();
    }

    public void requireActive(long userId) {
        if (findRole(userId).isEmpty()) {
            throw new ApiException(401, 40101, "登录已失效，请重新登录");
        }
    }

    /** Caller must already hold this user row through UserLocks, before locking conversation rows.
     * Locking reads bypass an older caller transaction's REPEATABLE READ snapshot. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void requireActiveLocked(long userId) {
        var role = jdbc.sql("SELECT role FROM `user` WHERE id=:id AND status='ACTIVE' AND role IN ('USER','ADMIN') FOR UPDATE")
                .param("id", userId).query(String.class).optional();
        if (role.isEmpty()) throw new ApiException(401, 40101, "登录已失效，请重新登录");
    }

    // Login holds this row until token issuance, so a changed password cannot obtain a fresh-version token.
    Optional<LoginAccount> findLoginAccount(String username) {
        return jdbc.sql("SELECT " + PROFILE_COLUMNS
                        + ", password_hash, status FROM `user` WHERE username = :username FOR UPDATE")
                .param("username", username)
                .query((rs, rowNumber) -> new LoginAccount(rs.getLong("id"), profile(rs), rs.getString("password_hash"), rs.getString("status")))
                .optional()
                .filter(account -> supportedRole(account.user()));
    }

    Optional<AccountResponse> findProfile(long userId) {
        return jdbc.sql("SELECT " + PROFILE_COLUMNS + " FROM `user` WHERE id = :id AND status = 'ACTIVE'")
                .param("id", userId)
                .query((rs, rowNumber) -> profile(rs))
                .optional()
                .filter(ActiveAccounts::supportedRole);
    }

    void initializeDemoPassword(long userId, String passwordHash) {
        jdbc.sql("""
                UPDATE `user`
                SET password_hash = :passwordHash
                WHERE id = :id AND status = 'ACTIVE' AND password_hash = :placeholder
                """)
                .param("id", userId)
                .param("passwordHash", passwordHash)
                .param("placeholder", UNINITIALIZED_PASSWORD)
                .update();
    }

    private static AccountResponse profile(ResultSet rs) throws SQLException {
        return new AccountResponse(Long.toString(rs.getLong("id")), rs.getString("username"),
                rs.getString("nickname"), rs.getString("avatar_url"), rs.getString("role"));
    }

    private static boolean supportedRole(AccountResponse account) {
        return "USER".equals(account.role()) || "ADMIN".equals(account.role());
    }

    record LoginAccount(long id, AccountResponse user, String passwordHash, String status) {
    }
}
