package com.momentsync.scenery;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.momentsync.admin.AdminAudit;
import com.momentsync.memory.Inputs;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminSceneryPostcardService {
    private static final String SELECT = """
            SELECT c.id,c.user_id,u.nickname,c.spot_id,s.name AS spot_name,s.campus,c.image_url,
                   c.blessing_text,c.template_code,c.visibility,c.status,c.created_at
            FROM scenery_postcard c
            JOIN `user` u ON u.id=c.user_id
            JOIN scenery_spot s ON s.id=c.spot_id
            """;
    private static final String FILTER = " WHERE (:status='' OR c.status=:status)";
    private static final Set<String> STATUSES = Set.of("PENDING", "APPROVED", "OFFLINE");
    private static final Set<String> REVIEW_STATUSES = Set.of("APPROVED", "OFFLINE");

    private final JdbcClient jdbc;
    private final AdminAudit audit;

    AdminSceneryPostcardService(JdbcClient jdbc, AdminAudit audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<AdminSceneryPostcard> list(String status, PageRequest page) {
        if (!status.isBlank() && !STATUSES.contains(status)) {
            throw ApiException.invalid("status 须为 PENDING、APPROVED 或 OFFLINE");
        }
        Map<String, Object> params = Map.of("status", status);
        long total = jdbc.sql("SELECT COUNT(*) FROM scenery_postcard c" + FILTER)
                .params(params).query(Long.class).single();
        var items = jdbc.sql(SELECT + FILTER + " ORDER BY c.created_at DESC,c.id DESC LIMIT :limit OFFSET :offset")
                .params(params).param("limit", page.pageSize()).param("offset", page.offset())
                .query(AdminSceneryPostcardService::row).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    @Transactional
    AdminSceneryPostcard review(long id, String status, long admin) {
        if (!REVIEW_STATUSES.contains(status)) {
            throw ApiException.invalid("status 须为 APPROVED 或 OFFLINE");
        }
        String current = jdbc.sql("SELECT status FROM scenery_postcard WHERE id=:id FOR UPDATE")
                .param("id", id).query(String.class).optional()
                .orElseThrow(AdminSceneryPostcardService::missing);
        if (!status.equals(current)) {
            jdbc.sql("UPDATE scenery_postcard SET status=:status WHERE id=:id")
                    .param("status", status).param("id", id).update();
            boolean approved = "APPROVED".equals(status);
            audit.record(admin, approved ? "SCENERY_POSTCARD_APPROVE" : "SCENERY_POSTCARD_OFFLINE",
                    "SCENERY_POSTCARD", id, approved ? "明信片审核通过" : "明信片已下架");
        }
        return find(id).orElseThrow(AdminSceneryPostcardService::missing);
    }

    private Optional<AdminSceneryPostcard> find(long id) {
        return jdbc.sql(SELECT + " WHERE c.id=:id").param("id", id)
                .query(AdminSceneryPostcardService::row).optional();
    }

    private static AdminSceneryPostcard row(ResultSet rs, int row) throws SQLException {
        return new AdminSceneryPostcard(
                rs.getString("id"),
                rs.getString("user_id"),
                rs.getString("nickname"),
                rs.getString("spot_id"),
                rs.getString("spot_name"),
                rs.getString("campus"),
                rs.getString("image_url"),
                rs.getString("blessing_text"),
                rs.getString("template_code"),
                rs.getString("visibility"),
                rs.getString("status"),
                Inputs.format(rs.getTimestamp("created_at").toLocalDateTime()));
    }

    private static ApiException missing() {
        return new ApiException(404, 40401, "明信片不存在");
    }
}
