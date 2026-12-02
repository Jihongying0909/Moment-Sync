package com.momentsync.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.notification.*;
import com.momentsync.web.*;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@Transactional(isolation = Isolation.READ_COMMITTED)
class InteractionController {
    enum Reaction {
        RESONATE,
        WARM,
        FUNNY,
        CHEER,
        FAVORITE
    }

    private final PostRepository posts;
    private final JdbcTemplate jdbc;
    private final NotificationService notifications;
    private final CurrentUserProvider users;

    InteractionController(
            PostRepository posts,
            JdbcTemplate jdbc,
            NotificationService notifications,
            CurrentUserProvider users) {
        this.posts = posts;
        this.jdbc = jdbc;
        this.notifications = notifications;
        this.users = users;
    }

    @PutMapping("/api/posts/{id}/rating")
    ApiResponse<?> rate(@PathVariable long id, @RequestBody JsonNode body) {
        long viewer = users.requireUserId();
        var field = body.path("score");
        if (!field.isIntegralNumber()
                || !field.canConvertToInt()
                || field.intValue() < 1
                || field.intValue() > 5) throw ApiException.invalid("评分须为 1–5 的整数");
        int score = field.intValue();
        long author = posts.visibleAuthor(id, viewer, true);
        var old =
                jdbc.queryForList(
                        "SELECT score FROM post_rating WHERE post_id=? AND user_id=?",
                        Integer.class,
                        id,
                        viewer);
        if (old.isEmpty() || old.get(0) != score) {
            if (old.isEmpty())
                jdbc.update(
                        "INSERT INTO post_rating(post_id,user_id,score) VALUES(?,?,?)",
                        id,
                        viewer,
                        score);
            else
                jdbc.update(
                        "UPDATE post_rating SET score=? WHERE post_id=? AND user_id=?",
                        score,
                        id,
                        viewer);
            jdbc.update(
                    """
UPDATE post SET rating_avg=(SELECT AVG(score) FROM post_rating WHERE post_id=?),
rating_count=(SELECT COUNT(*) FROM post_rating WHERE post_id=?) WHERE id=?
""",
                    id,
                    id,
                    id);
            notifications.send(
                    new NotificationCommand(
                            author, viewer, NotificationType.RATING, "POST", id, "印记收到评分"));
        }
        return ApiResponse.success(posts.findVisible(id, viewer));
    }

    @PostMapping("/api/posts/{id}/reactions")
    ApiResponse<?> add(@PathVariable long id, @RequestBody ReactionInput input) {
        long viewer = users.requireUserId();
        long author = posts.visibleAuthor(id, viewer, true);
        if (input.type() == null) throw ApiException.invalid("缺少回响类型");
        String type = input.type().name();
        if (jdbc.queryForObject(
                        "SELECT COUNT(*) FROM post_reaction WHERE post_id=? AND user_id=? AND"
                            + " reaction_type=?",
                        Integer.class,
                        id,
                        viewer,
                        type)
                == 0) {
            jdbc.update(
                    "INSERT INTO post_reaction(post_id,user_id,reaction_type) VALUES(?,?,?)",
                    id,
                    viewer,
                    type);
            notifications.send(
                    new NotificationCommand(
                            author,
                            viewer,
                            NotificationType.valueOf(type),
                            "POST",
                            id,
                            input.type() == Reaction.FAVORITE ? "印记被收藏" : "印记收到回响"));
        }
        return ApiResponse.success(null);
    }

    record ReactionInput(Reaction type) {}

    @DeleteMapping("/api/posts/{id}/reactions")
    ApiResponse<?> remove(@PathVariable long id, @RequestParam(required = false) Reaction type) {
        long viewer = users.requireUserId();
        posts.visibleAuthor(id, viewer, true);
        if (type == null) throw ApiException.invalid("缺少回响类型");
        jdbc.update(
                "DELETE FROM post_reaction WHERE post_id=? AND user_id=? AND reaction_type=?",
                id,
                viewer,
                type.name());
        return ApiResponse.success(null);
    }

    @GetMapping("/api/memories/favorites")
    ApiResponse<?> favorites(
            @RequestParam(defaultValue = "FAVORITE") String type,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        if (!"REACTIONS".equals(type)) {
            try {
                Reaction.valueOf(type);
            } catch (IllegalArgumentException ex) {
                throw ApiException.invalid("未知回响类型");
            }
        }
        return ApiResponse.success(
                posts.saved(users.requireUserId(), type, new PageRequest(page, pageSize)));
    }
}
