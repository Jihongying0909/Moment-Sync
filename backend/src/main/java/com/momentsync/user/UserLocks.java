package com.momentsync.user;

import java.util.Collection;
import java.util.List;

import com.momentsync.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Lock users before relationship or conversation rows. Does not authorize callers. */
@Component
public class UserLocks {
    private final JdbcClient jdbc;

    public UserLocks(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void lockPair(long first, long second) {
        lockUsers(List.of(first, second));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void lockUsers(Collection<Long> userIds) {
        if (userIds == null || userIds.size() > 100 || userIds.stream().anyMatch(id -> id == null || id <= 0)) {
            throw ApiException.invalid("用户 ID 必须为正整数，每批最多 100 项");
        }
        for (long id : userIds.stream().distinct().sorted().toList()) {
            jdbc.sql("SELECT id FROM `user` WHERE id=:id FOR UPDATE").param("id", id).query(Long.class).optional();
        }
    }
}
