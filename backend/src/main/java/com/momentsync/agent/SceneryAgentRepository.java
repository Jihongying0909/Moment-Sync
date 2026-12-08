package com.momentsync.agent;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;

import com.momentsync.scenery.SceneryJson;
import com.momentsync.web.DatabaseReads;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class SceneryAgentRepository {
    private final JdbcClient jdbc;

    SceneryAgentRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<Spot> all() {
        return DatabaseReads.read(() -> jdbc.sql("""
                SELECT id,code,name,campus,location_hint,category,bloom_months_json,stamp_label,
                       map_x,map_y,cover_url,description,photo_tip,fallback_quotes_json
                FROM scenery_spot ORDER BY sort_order,id
                """).query(SceneryAgentRepository::row).list());
    }

    Optional<Spot> find(long id) {
        return DatabaseReads.read(() -> jdbc.sql("""
                SELECT id,code,name,campus,location_hint,category,bloom_months_json,stamp_label,
                       map_x,map_y,cover_url,description,photo_tip,fallback_quotes_json
                FROM scenery_spot WHERE id=:id
                """).param("id", id).query(SceneryAgentRepository::row).optional());
    }

    private static Spot row(ResultSet rs, int row) throws SQLException {
        return new Spot(Long.toString(rs.getLong("id")), rs.getString("code"), rs.getString("name"),
                rs.getString("campus"), rs.getString("location_hint"), rs.getString("category"),
                SceneryJson.months(rs.getString("bloom_months_json")), rs.getString("stamp_label"),
                rs.getDouble("map_x"), rs.getDouble("map_y"), rs.getString("cover_url"),
                rs.getString("description"), rs.getString("photo_tip"),
                SceneryJson.quotes(rs.getString("fallback_quotes_json")));
    }

    record Spot(String id, String code, String name, String campus, String locationHint, String category,
                List<Integer> bloomMonths, String stampLabel, double mapX, double mapY, String coverUrl,
                String description, String photoTip, List<String> fallbackQuotes) {
    }
}
