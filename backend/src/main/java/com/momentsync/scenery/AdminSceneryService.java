package com.momentsync.scenery;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Map;
import java.util.Objects;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.momentsync.admin.AdminAudit;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminSceneryService {
    private static final String FILTER = """
            FROM scenery_spot WHERE (:campus='' OR campus=:campus) AND (:category='' OR category=:category)
              AND (name LIKE :keyword ESCAPE '!' OR code LIKE :keyword ESCAPE '!')
            """;
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final AdminAudit audit;

    AdminSceneryService(JdbcClient jdbc, ObjectMapper json, AdminAudit audit) {
        this.jdbc = jdbc;
        this.json = json;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<AdminScenerySpot> list(String keyword, String campus, String category, PageRequest page) {
        var filters = Map.of("campus", campus, "category", category, "keyword", RequestValues.contains(keyword));
        long total = jdbc.sql("SELECT COUNT(*) " + FILTER).params(filters).query(Long.class).single();
        var items = jdbc.sql("SELECT * " + FILTER + " ORDER BY sort_order,id LIMIT :limit OFFSET :offset")
                .params(filters).param("limit", page.pageSize()).param("offset", page.offset())
                .query(AdminSceneryService::row).list();
        return new PageResult<>(items, total, page.page(), page.pageSize());
    }

    @Transactional
    AdminScenerySpot create(AdminScenerySpot spot, long admin) {
        var key = new GeneratedKeyHolder();
        try {
            bind(jdbc.sql("""
                    INSERT INTO scenery_spot(code,name,campus,category,bloom_months_json,map_x,map_y,
                        location_hint,stamp_label,cover_url,description,photo_tip,fallback_quotes_json,is_featured,sort_order)
                    VALUES (:code,:name,:campus,:category,:months,:mapX,:mapY,:locationHint,:stampLabel,
                        :coverUrl,:description,:photoTip,:quotes,:featured,:sortOrder)
                    """), spot).update(key, "id");
        } catch (DuplicateKeyException ex) {
            throw duplicateCode();
        }
        long id = Objects.requireNonNull(key.getKey()).longValue();
        audit.record(admin, "SCENERY_SPOT_CREATE", "SCENERY_SPOT", id, "新增风物点位 " + spot.name());
        return lock(id);
    }

    @Transactional
    AdminScenerySpot edit(long id, JsonNode body, long admin) {
        var spot = AdminScenerySpot.from(body, lock(id));
        try {
            bind(jdbc.sql("""
                    UPDATE scenery_spot SET code=:code,name=:name,campus=:campus,category=:category,
                      bloom_months_json=:months,map_x=:mapX,map_y=:mapY,location_hint=:locationHint,
                      stamp_label=:stampLabel,cover_url=:coverUrl,description=:description,photo_tip=:photoTip,
                      fallback_quotes_json=:quotes,is_featured=:featured,sort_order=:sortOrder WHERE id=:id
                    """), spot).param("id", id).update();
        } catch (DuplicateKeyException ex) {
            throw duplicateCode();
        }
        audit.record(admin, "SCENERY_SPOT_UPDATE", "SCENERY_SPOT", id, "编辑风物点位 " + spot.name());
        return spot;
    }

    @Transactional
    void delete(long id, long admin) {
        var spot = lock(id);
        boolean referenced = jdbc.sql("""
                SELECT EXISTS(SELECT 1 FROM scenery_stamp WHERE spot_id=:id)
                    OR EXISTS(SELECT 1 FROM scenery_postcard WHERE spot_id=:id)
                    OR EXISTS(SELECT 1 FROM post WHERE scenery_spot_id=:id)
                """).param("id", id).query(Boolean.class).single();
        if (referenced) throw new ApiException(409, 40901, "点位已有印章、明信片或印记，无法删除");
        jdbc.sql("DELETE FROM scenery_wish WHERE spot_id=:id").param("id", id).update();
        try {
            jdbc.sql("DELETE FROM scenery_spot WHERE id=:id").param("id", id).update();
        } catch (DataIntegrityViolationException ex) {
            if (ex.getMostSpecificCause() instanceof SQLException sql
                    && (sql.getErrorCode() == 1451 || "23503".equals(sql.getSQLState()))) {
                throw new ApiException(409, 40901, "点位仍有关联数据，无法删除");
            }
            throw ex;
        }
        audit.record(admin, "SCENERY_SPOT_DELETE", "SCENERY_SPOT", id, "删除风物点位 " + spot.name());
    }

    private AdminScenerySpot lock(long id) {
        return jdbc.sql("SELECT * FROM scenery_spot WHERE id=:id FOR UPDATE").param("id", id)
                .query(AdminSceneryService::row).optional()
                .orElseThrow(() -> new ApiException(404, 40401, "风物点位不存在"));
    }

    private JdbcClient.StatementSpec bind(JdbcClient.StatementSpec sql, AdminScenerySpot spot) {
        return sql.param("code", spot.code()).param("name", spot.name()).param("campus", spot.campus())
                .param("category", spot.category()).param("mapX", spot.mapX()).param("mapY", spot.mapY())
                .param("locationHint", spot.locationHint()).param("stampLabel", spot.stampLabel())
                .param("coverUrl", spot.coverUrl()).param("description", spot.description())
                .param("photoTip", spot.photoTip()).param("featured", spot.featured()).param("sortOrder", spot.sortOrder())
                .param("months", json.valueToTree(spot.bloomMonths()).toString())
                .param("quotes", json.valueToTree(spot.fallbackQuotes()).toString());
    }

    private static AdminScenerySpot row(ResultSet rs, int row) throws SQLException {
        return new AdminScenerySpot(rs.getString("id"), rs.getString("code"), rs.getString("name"),
                rs.getString("campus"), rs.getString("category"), SceneryJson.months(rs.getString("bloom_months_json")),
                rs.getBigDecimal("map_x"), rs.getBigDecimal("map_y"), rs.getString("location_hint"),
                rs.getString("stamp_label"), rs.getString("cover_url"), rs.getString("description"), rs.getString("photo_tip"),
                SceneryJson.quotes(rs.getString("fallback_quotes_json")), rs.getBoolean("is_featured"), rs.getInt("sort_order"));
    }

    private static ApiException duplicateCode() {
        return new ApiException(409, 40901, "点位编码已存在");
    }
}
