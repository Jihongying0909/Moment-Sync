package com.momentsync.admin;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
public class AdminAudit {
    private final JdbcClient jdbc;

    AdminAudit(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(long admin, String action, String targetType, long targetId, String description) {
        jdbc.sql("""
                INSERT INTO admin_audit_log (admin_id,action,target_type,target_id,detail)
                VALUES (:admin,:action,:type,:targetId,:detail)
                """).param("admin", admin).param("action", action).param("type", targetType)
                .param("targetId", Long.toString(targetId)).param("detail", description).update();
    }
}
