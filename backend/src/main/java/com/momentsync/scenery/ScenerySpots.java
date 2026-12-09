package com.momentsync.scenery;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.momentsync.memory.Inputs;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

@Service
class ScenerySpots {
    private static final String SELECT = """
            SELECT s.*, mine.stamped_at, wish.id AS my_wish,
                   COALESCE(st.n,0) AS stamps, COALESCE(w.n,0) AS wishes, COALESCE(c.n,0) AS cards
            FROM scenery_spot s
            LEFT JOIN scenery_stamp mine ON mine.spot_id=s.id AND mine.user_id=:viewer
            LEFT JOIN scenery_wish wish ON wish.spot_id=s.id AND wish.user_id=:viewer
            LEFT JOIN (SELECT spot_id, COUNT(*) n FROM scenery_stamp GROUP BY spot_id) st ON st.spot_id=s.id
            LEFT JOIN (SELECT spot_id, COUNT(*) n FROM scenery_wish GROUP BY spot_id) w ON w.spot_id=s.id
            LEFT JOIN (SELECT spot_id, COUNT(*) n FROM scenery_postcard
                       WHERE user_id=:viewer OR (visibility='PUBLIC' AND status='APPROVED')
                       GROUP BY spot_id) c ON c.spot_id=s.id
            """;

    record Spot(String id, String code, String name, String campus, String locationHint, String category,
                List<Integer> bloomMonths, boolean inSeason, String stampLabel, BigDecimal mapX, BigDecimal mapY,
                String coverUrl, String description, String photoTip, boolean stamped, LocalDateTime stampedAt,
                boolean wished, long stampUserCount, long wishUserCount, long postcardCount,
                @JsonInclude(JsonInclude.Include.NON_NULL) List<String> fallbackQuotes) {}
    record Album(int totalCount, long unlockedCount, List<Spot> items) {}

    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    ScenerySpots(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    static int validMonth(int month) {
        if (month < 1 || month > 12) throw ApiException.invalid("月份须为 1–12");
        return month;
    }

    Album list(long viewer, String campus, String category, Integer month, boolean inSeasonOnly) {
        var params = new MapSqlParameterSource("viewer", viewer);
        var sql = new StringBuilder(SELECT).append(" WHERE 1=1");
        if (campus != null) {
            params.addValue("campus", RequestValues.choice(campus, "campus", Set.of("YUEHAI", "LIHU")));
            sql.append(" AND s.campus=:campus");
        }
        if (category != null) {
            params.addValue("category", RequestValues.choice(category, "category", Set.of("FLORA", "ARCHITECTURE", "LIFESTYLE")));
            sql.append(" AND s.category=:category");
        }
        int season = month == null ? LocalDate.now(clock).getMonthValue() : validMonth(month);
        var items = jdbc.query(sql.append(" ORDER BY s.sort_order,s.id").toString(), params,
                (rs, n) -> spot(rs, season, false));
        if (month != null || inSeasonOnly) items = items.stream().filter(Spot::inSeason).toList();
        return new Album(items.size(), items.stream().filter(Spot::stamped).count(), items);
    }

    Spot detail(long viewer, long spotId) {
        int month = LocalDate.now(clock).getMonthValue();
        return jdbc.query(SELECT + " WHERE s.id=:spot", new MapSqlParameterSource("viewer", viewer).addValue("spot", spotId),
                (rs, n) -> spot(rs, month, true)).stream().findFirst().orElseThrow(Inputs::missing);
    }

    void requireSpot(long spotId, boolean lock) {
        var sql = "SELECT id FROM scenery_spot WHERE id=:spot" + (lock ? " FOR UPDATE" : "");
        if (jdbc.queryForList(sql, new MapSqlParameterSource("spot", spotId), Long.class).isEmpty()) throw Inputs.missing();
    }

    private Spot spot(ResultSet rs, int month, boolean detail) throws SQLException {
        var months = SceneryJson.months(rs.getString("bloom_months_json"));
        var stampedAt = rs.getObject("stamped_at", LocalDateTime.class);
        return new Spot(rs.getString("id"), rs.getString("code"), rs.getString("name"),
                rs.getString("campus"), rs.getString("location_hint"), rs.getString("category"), months,
                months.isEmpty() || months.contains(month), rs.getString("stamp_label"), rs.getBigDecimal("map_x"),
                rs.getBigDecimal("map_y"), rs.getString("cover_url"), rs.getString("description"), rs.getString("photo_tip"),
                stampedAt != null, stampedAt, rs.getObject("my_wish") != null, rs.getLong("stamps"),
                rs.getLong("wishes"), rs.getLong("cards"),
                detail ? SceneryJson.quotes(rs.getString("fallback_quotes_json")) : null);
    }
}
