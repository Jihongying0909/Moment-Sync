package com.momentsync.post;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.momentsync.auth.ActiveAccounts;
import com.momentsync.circle.CircleService;
import com.momentsync.media.MediaAssets;
import com.momentsync.memory.Inputs;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.scenery.SceneryStampResponse;
import com.momentsync.scenery.SceneryStampService;
import com.momentsync.web.ApiException;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@Service
class PostService {
    private final PostRepository posts;
    private final ActiveAccounts accounts;
    private final ContentPolicy policy;
    private final NamedParameterJdbcTemplate jdbc;
    private final CircleService circles;
    private final MediaAssets assets;
    private final PostViews views;
    private final Clock clock;
    private final SceneryStampService stamps;
    private final ObjectMapper json;

    PostService(
            PostRepository posts,
            ActiveAccounts accounts,
            ContentPolicy policy,
            NamedParameterJdbcTemplate jdbc,
            CircleService circles,
            MediaAssets assets,
            PostViews views,
            Clock clock,
            SceneryStampService stamps,
            ObjectMapper json) {
        this.posts = posts;
        this.accounts = accounts;
        this.policy = policy;
        this.jdbc = jdbc;
        this.circles = circles;
        this.assets = assets;
        this.views = views;
        this.clock = clock;
        this.stamps = stamps;
        this.json = json;
    }

    @Transactional
    Object publish(long user, CreatePostRequest request) {
        return write(null, user, request);
    }

    @Transactional
    Object edit(long id, long user, CreatePostRequest request) {
        return write(id, user, request);
    }

    private Object write(Long id, long user, CreatePostRequest r) {
        accounts.requireActive(user);
        policy.check(r.title());
        policy.check(r.content());
        LocalDateTime now = LocalDateTime.now(clock);
        if (r.eventDate() != null && r.eventDate().isAfter(now.toLocalDate()))
            throw ApiException.invalid("事件日期不能晚于今天");
        if (r.circleId() != null) circles.requireActiveMember(r.circleId(), user);
        boolean creating = id == null;
        Existing current = null;
        if (id != null) {
            current = owned(id, user);
            if (r.scenerySpotId() != null && !Objects.equals(r.scenerySpotId(), current.spotId()))
                throw ApiException.invalid("发布后不能新增或更换关联风物");
            if (!current.status().equals("PUBLISHED"))
                throw new ApiException(409, 40901, "当前状态不能编辑");
            if (current.unlock() != null && current.unlock().isAfter(now)) throw locked();
            if (current.unlock() != null && !Objects.equals(current.unlock(), r.unlockAt()))
                throw ApiException.invalid("已创建胶囊的开启时间不可更改");
        }
        if (r.unlockAt() != null
                && ((!r.unlockAt().isAfter(now)
                                && (current == null || !r.unlockAt().equals(current.unlock())))
                        || r.eventDate() == null)) throw ApiException.invalid("胶囊须填写事件日期和未来开启时间");
        if (creating && r.scenerySpotId() != null) stamps.lockSpot(r.scenerySpotId());
        posts.requireActiveTags(r.tagIds());
        var canonical = new ArrayList<CreatePostRequest.Media>();
        for (var m : r.media())
            canonical.add(
                    new CreatePostRequest.Media(
                            m.type(),
                            assets.authorizeReference(
                                    m.url(),
                                    user,
                                    m.type(),
                                    !r.visibility().equals("PUBLIC") || r.unlockAt() != null,
                                    id),
                            canonical.size()));
        if (r.unlockAt() != null && r.unlockAt().isAfter(now))
            for (var m : canonical) assets.requireCapsuleExclusive(m.url(), id);
        var p =
                new MapSqlParameterSource("user", user)
                        .addValue("title", r.title())
                        .addValue("content", r.content())
                        .addValue("mood", r.mood())
                        .addValue("location", r.campusLocation())
                        .addValue("date", r.eventDate())
                        .addValue("circle", r.circleId())
                        .addValue("unlock", r.unlockAt())
                        .addValue("visibility", r.visibility())
                        .addValue("spot", r.scenerySpotId());
        if (id == null) {
            var key = new GeneratedKeyHolder();
            jdbc.update(
                    "INSERT INTO"
                        + " post(user_id,title,content,mood,campus_location,event_date,circle_id,unlock_at,visibility,status,scenery_spot_id)"
                        + " VALUES(:user,:title,:content,:mood,:location,:date,:circle,:unlock,:visibility,'PUBLISHED',:spot)",
                    p,
                    key,
                    new String[] {"id"});
            id = Objects.requireNonNull(key.getKey()).longValue();
        } else {
            p.addValue("id", id);
            jdbc.update(
                    "UPDATE post SET circle_pinned=CASE WHEN circle_id=:circle THEN circle_pinned"
                        + " ELSE 0"
                        + " END,title=:title,content=:content,mood=:mood,campus_location=:location,event_date=:date,circle_id=:circle,unlock_at=:unlock,visibility=:visibility,updated_at=CURRENT_TIMESTAMP"
                        + " WHERE id=:id",
                    p);
            jdbc.update("DELETE FROM post_media WHERE post_id=:id", Map.of("id", id));
            jdbc.update("DELETE FROM post_tag WHERE post_id=:id", Map.of("id", id));
        }
        for (var m : canonical)
            jdbc.update(
                    "INSERT INTO post_media(post_id,media_type,media_url,sort_order)"
                            + " VALUES(:id,:type,:url,:sort)",
                    Map.of("id", id, "type", m.type(), "url", m.url(), "sort", m.sortOrder()));
        for (long tag : r.tagIds())
            jdbc.update(
                    "INSERT INTO post_tag(post_id,tag_id) VALUES(:id,:tag)",
                    Map.of("id", id, "tag", tag));
        SceneryStampResponse unlocked =
                creating && r.scenerySpotId() != null
                        ? stamps.unlock(user, r.scenerySpotId(), id, null)
                        : null;
        if (r.unlockAt() != null && r.unlockAt().isAfter(now)) {
            var response = new LinkedHashMap<String, Object>();
            response.put("id", id.toString());
            response.put("title", r.title());
            response.put("unlockAt", Inputs.format(r.unlockAt()));
            response.put("locked", true);
            response.put(
                    "scenerySpotId",
                    r.scenerySpotId() == null ? null : r.scenerySpotId().toString());
            response.put("newlyUnlockedStamp", unlocked);
            return response;
        }
        PostResponse response = views.one(id, user);
        if (!creating) return response;
        ObjectNode result = json.valueToTree(response);
        result.set("newlyUnlockedStamp", json.valueToTree(unlocked));
        return result;
    }

    @Transactional
    void delete(long id, long user) {
        accounts.requireActive(user);
        owned(id, user);
        jdbc.update(
                "UPDATE post SET status='DELETED',updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                Map.of("id", id));
    }

    @Transactional(readOnly = true)
    PostResponse detail(long id, long user) {
        if (id <= 0) throw ApiException.invalid("印记 ID 必须为正整数");
        var locks =
                jdbc.queryForList(
                        "SELECT id FROM post WHERE id=:id AND user_id=:u AND status='PUBLISHED' AND"
                                + " unlock_at>:now",
                        Map.of("id", id, "u", user, "now", LocalDateTime.now(clock)),
                        Long.class);
        if (!locks.isEmpty()) throw locked();
        return views.one(id, user);
    }

    private record Existing(String status, LocalDateTime unlock, Long spotId) {}

    private Existing owned(long id, long user) {
        var rows =
                jdbc.query(
                        "SELECT user_id,status,unlock_at,scenery_spot_id FROM post WHERE id=:id FOR"
                            + " UPDATE",
                        Map.of("id", id),
                        (rs, n) -> {
                            if (rs.getLong("user_id") != user)
                                throw new ApiException(403, 40301, "只能修改本人印记");
                            return new Existing(
                                    rs.getString("status"),
                                    rs.getObject("unlock_at", LocalDateTime.class),
                                    rs.getObject("scenery_spot_id", Long.class));
                        });
        if (rows.isEmpty()) throw Inputs.missing();
        return rows.get(0);
    }

    private static ApiException locked() {
        return new ApiException(403, 40303, "时光胶囊尚未开启");
    }
}
