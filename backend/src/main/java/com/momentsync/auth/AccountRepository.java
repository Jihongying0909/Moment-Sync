package com.momentsync.auth;

import java.util.Optional;

import com.momentsync.web.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class AccountRepository {
    private final JdbcClient jdbc;

    AccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    long create(String username, String hash, String nickname) {
        GeneratedKeyHolder key = new GeneratedKeyHolder();
        try {
            jdbc.sql("INSERT INTO `user` (username,password_hash,nickname,role,status) VALUES (:username,:hash,:nickname,'USER','ACTIVE')")
                    .param("username", username).param("hash", hash).param("nickname", nickname).update(key, "id");
        } catch (DuplicateKeyException exception) {
            throw new ApiException(409, 40901, "用户名已存在");
        }
        return key.getKey().longValue();
    }

    Optional<String> activePasswordHash(long id) {
        return jdbc.sql("SELECT password_hash FROM `user` WHERE id=:id AND status='ACTIVE'")
                .param("id", id).query(String.class).optional();
    }

    int changePassword(long id, String oldHash, String newHash) {
        return jdbc.sql("""
                UPDATE `user` SET password_hash=:newHash, credential_version=credential_version+1
                WHERE id=:id AND password_hash=:oldHash AND status='ACTIVE'
                """)
                .param("newHash", newHash).param("oldHash", oldHash).param("id", id).update();
    }
}
