package com.momentsync.admin;

import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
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

    @Transactional(readOnly = true)
    PageResult<Row> list(String action, Long adminId, String targetType, PageRequest page) {
        return new AdminPage("FROM admin_audit_log l JOIN `user` u ON u.id=l.admin_id WHERE 1=1")
                .filter("action", action, "l.action=:action").filter("adminId", adminId, "l.admin_id=:adminId")
                .filter("targetType", targetType, "l.target_type=:targetType")
                .read(jdbc, "l.id,l.admin_id,u.nickname,l.action,l.target_type,l.target_id,l.detail,l.created_at",
                        "l.created_at DESC,l.id DESC", page, (rs, row) -> new Row(rs.getString("id"),
                                rs.getString("admin_id"), rs.getString("nickname"), rs.getString("action"),
                                rs.getString("target_type"), rs.getString("target_id"), rs.getString("detail"),
                                AdminPage.dateTime(rs, "created_at")));
    }

    record Row(String id, String adminId, String adminNickname, String action, String targetType,
               String targetId, String description, String createdAt) {}
}
