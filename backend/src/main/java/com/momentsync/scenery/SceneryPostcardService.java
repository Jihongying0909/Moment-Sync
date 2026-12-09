package com.momentsync.scenery;

import com.momentsync.auth.ActiveAccounts;
import com.momentsync.media.MediaAssets;
import com.momentsync.memory.Inputs;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.web.PageRequest;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
class SceneryPostcardService {
    private final NamedParameterJdbcTemplate jdbc;
    private final ActiveAccounts accounts;
    private final ContentPolicy policy;
    private final MediaAssets assets;
    private final SceneryStampService stamps;
    private final Clock clock;

    SceneryPostcardService(
            NamedParameterJdbcTemplate jdbc,
            ActiveAccounts accounts,
            ContentPolicy policy,
            MediaAssets assets,
            SceneryStampService stamps,
            Clock clock) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.policy = policy;
        this.assets = assets;
        this.stamps = stamps;
        this.clock = clock;
    }

    record Saved(SceneryPostcardResponse postcard, SceneryStampResponse newlyUnlockedStamp) {}

    record Page(List<SceneryPostcardResponse> items, long total, int page, int size) {}

    @Transactional
    Saved save(long user, SceneryPostcardRequest r) {
        accounts.requireActive(user);
        policy.check(r.blessingText());
        var spot = stamps.lockSpot(r.spotId());
        String image = assets.authorizePostcardImage(r.imageUrl(), user);
        var now = LocalDateTime.now(clock).withNano(0);
        var p =
                new MapSqlParameterSource("user", user)
                        .addValue("spot", r.spotId())
                        .addValue("image", image)
                        .addValue("blessing", r.blessingText())
                        .addValue("template", r.templateCode())
                        .addValue("visibility", r.visibility())
                        .addValue("status", "PENDING")
                        .addValue("now", now);
        var key = new GeneratedKeyHolder();
        jdbc.update(
                "INSERT INTO"
                    + " scenery_postcard(user_id,spot_id,image_url,blessing_text,template_code,visibility,status,created_at)"
                    + " VALUES(:user,:spot,:image,:blessing,:template,:visibility,:status,:now)",
                p,
                key,
                new String[] {"id"});
        long id = Objects.requireNonNull(key.getKey()).longValue();
        var stamp = stamps.unlock(user, r.spotId(), null, id);
        return new Saved(
                new SceneryPostcardResponse(
                        Long.toString(id),
                        Long.toString(r.spotId()),
                        spot.name(),
                        spot.campus(),
                        spot.stampLabel(),
                        image,
                        r.blessingText(),
                        r.templateCode(),
                        r.visibility(),
                        "PENDING",
                        Inputs.format(now)),
                stamp);
    }

    @Transactional(readOnly = true)
    Page mine(long user, int page, int size) {
        accounts.requireActive(user);
        var paging = new PageRequest(page, size);
        var p = Map.of("user", user, "limit", size, "offset", paging.offset());
        long total =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM scenery_postcard WHERE user_id=:user", p, Long.class);
        var items =
                jdbc.query(
                        "SELECT c.*,s.name,s.campus,s.stamp_label FROM scenery_postcard c JOIN"
                            + " scenery_spot s ON s.id=c.spot_id WHERE c.user_id=:user ORDER BY"
                            + " c.created_at DESC,c.id DESC LIMIT :limit OFFSET :offset",
                        p,
                        (rs, n) ->
                                new SceneryPostcardResponse(
                                        rs.getString("id"),
                                        rs.getString("spot_id"),
                                        rs.getString("name"),
                                        rs.getString("campus"),
                                        rs.getString("stamp_label"),
                                        rs.getString("image_url"),
                                        rs.getString("blessing_text"),
                                        rs.getString("template_code"),
                                        rs.getString("visibility"),
                                        rs.getString("status"),
                                        Inputs.format(
                                                rs.getTimestamp("created_at").toLocalDateTime())));
        return new Page(items, total, page, size);
    }
}
