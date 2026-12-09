package com.momentsync.scenery;

import com.momentsync.memory.Inputs;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

import java.time.*;
import java.util.*;

/** Called inside the content transaction: a failed publish must never leave a stamp behind. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class SceneryStampService {
    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    public SceneryStampService(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public record Spot(long id, String name, String campus, String stampLabel) {}

    /** Lock before media rows, matching the administrator's point deletion lock. */
    public Spot lockSpot(long id) {
        if (id <= 0) throw com.momentsync.web.ApiException.invalid("风物 ID 须为正整数");
        return jdbc
                .query(
                        "SELECT id,name,campus,stamp_label FROM scenery_spot WHERE id=:id FOR"
                            + " UPDATE",
                        Map.of("id", id),
                        (rs, n) ->
                                new Spot(
                                        rs.getLong(1),
                                        rs.getString(2),
                                        rs.getString(3),
                                        rs.getString(4)))
                .stream()
                .findFirst()
                .orElseThrow(Inputs::missing);
    }

    public SceneryStampResponse unlock(long user, long spotId, Long postId, Long postcardId) {
        if ((postId == null) == (postcardId == null))
            throw new IllegalArgumentException("Exactly one stamp source is required");
        Spot spot = lockSpot(spotId);
        LocalDateTime now = LocalDateTime.now(clock).withNano(0);
        var p =
                new MapSqlParameterSource("user", user)
                        .addValue("spot", spotId)
                        .addValue("post", postId)
                        .addValue("card", postcardId)
                        .addValue("now", now);
        int inserted =
                jdbc.update(
                        "INSERT IGNORE INTO"
                            + " scenery_stamp(user_id,spot_id,first_post_id,first_postcard_id,stamped_at)"
                            + " VALUES(:user,:spot,:post,:card,:now)",
                        p);
        if (inserted == 1)
            return new SceneryStampResponse(
                    Long.toString(spotId), spot.name(), spot.stampLabel(), Inputs.format(now));
        // Use a current read: another transaction may have committed after this one's snapshot.
        if (inserted != 0
                || jdbc.queryForList(
                                "SELECT id FROM scenery_stamp WHERE user_id=:user AND spot_id=:spot"
                                    + " FOR UPDATE",
                                p,
                                Long.class)
                        .isEmpty())
            throw new IllegalStateException("Stamp insert was ignored without an existing stamp");
        return null;
    }
}
