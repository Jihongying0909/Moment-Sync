package com.momentsync.social;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.chat.ChatConversations;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.web.*;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/buddies")
@Transactional(isolation = Isolation.READ_COMMITTED)
class BuddyController {
    private final JdbcClient jdbc;
    private final CurrentUserProvider users;
    private final ChatConversations chats;
    private final ContentPolicy policy;

    BuddyController(
            JdbcClient jdbc,
            CurrentUserProvider users,
            ChatConversations chats,
            ContentPolicy policy) {
        this.jdbc = jdbc;
        this.users = users;
        this.chats = chats;
        this.policy = policy;
    }

    record Draft(
            String title,
            String description,
            String category,
            String campusLocation,
            @JsonAlias("activityTime") String eventTime,
            @JsonAlias("capacity") Integer maxMembers) {}

    record Signup(String userId, String note) {}

    record Note(@JsonAlias("message") String note) {}

    record Message(String content) {}

    record Card(
            String id,
            String userId,
            String title,
            String description,
            String category,
            String campusLocation,
            LocalDateTime eventTime,
            int maxMembers,
            int memberCount) {}

    record Listing(String id, String userId, String content, LocalDateTime createdAt) {}

    private String checked(String value, int max) {
        if (value == null || value.isBlank() || value.strip().length() > max)
            throw ApiException.invalid("文字为空或超长");
        policy.check(value.strip());
        return value.strip();
    }

    @PostMapping
    ApiResponse<?> create(@RequestBody Draft draft) {
        long viewer = users.requireUserId();
        int capacity = draft.maxMembers() == null ? 2 : draft.maxMembers();
        if (capacity < 2 || capacity > 50) throw ApiException.invalid("招募人数须为 2–50 人（含发起者）");
        var key = new GeneratedKeyHolder();
        jdbc.sql(
                        """
INSERT INTO buddy_post(user_id,title,description,category,campus_location,event_time,max_members)
VALUES(?,?,?,?,?,?,?)
""")
                .params(
                        Arrays.asList(
                                viewer,
                                checked(draft.title(), 100),
                                draft.description() == null || draft.description().isBlank()
                                        ? ""
                                        : checked(draft.description(), 500),
                                draft.category() == null || draft.category().isBlank()
                                        ? "OTHER"
                                        : checked(draft.category(), 30),
                                draft.campusLocation() == null || draft.campusLocation().isBlank()
                                        ? null
                                        : checked(draft.campusLocation(), 100),
                                eventTime(draft.eventTime()),
                                capacity))
                .update(key, "id");
        return ApiResponse.success(Map.of("id", Objects.requireNonNull(key.getKey()).toString()));
    }

    private LocalDateTime eventTime(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            var time = LocalDateTime.parse(value.strip().replace(' ', 'T'));
            if (time.getYear() < 1000 || time.getYear() > 9999) throw ApiException.invalid("活动年份须为 1000–9999");
            return time;
        } catch (java.time.format.DateTimeParseException invalid) {
            throw ApiException.invalid("活动时间格式为 yyyy-MM-dd HH:mm");
        }
    }

    @GetMapping("/{id}")
    ApiResponse<?> detail(@PathVariable long id) {
        long viewer = users.requireUserId();
        var post = recruitment(id, false);
        var members = joined(id);
        var result =
                jdbc.sql(
                                "SELECT title,description,category,campus_location,event_time FROM"
                                    + " buddy_post WHERE id=?")
                        .param(id)
                        .query(
                                (rs, n) -> {
                                    Map<String, Object> detail = new LinkedHashMap<>();
                                    detail.put("id", Long.toString(id));
                                    detail.put("userId", Long.toString(post.owner()));
                                    detail.put("title", rs.getString(1));
                                    detail.put("description", rs.getString(2));
                                    detail.put("category", rs.getString(3));
                                    detail.put("campusLocation", rs.getString(4));
                                    detail.put("eventTime", rs.getObject(5, LocalDateTime.class));
                                    detail.put("signupCount", members.size() + 1);
                                    detail.put("capacity", post.capacity());
                                    detail.put(
                                            "joined",
                                            viewer == post.owner() || members.contains(viewer));
                                    return detail;
                                })
                        .single();
        if (viewer == post.owner()) {
            result.put(
                    "signups",
                    jdbc.sql(
                                    "SELECT user_id,note FROM buddy_signup WHERE buddy_id=? AND"
                                        + " status='JOINED' ORDER BY id")
                            .param(id)
                            .query((rs, n) -> new Signup(rs.getString(1), rs.getString(2)))
                            .list());
        }
        return ApiResponse.success(result);
    }

    @GetMapping
    ApiResponse<?> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(defaultValue = "") String category) {
        users.requireUserId();
        var pagination = new PageRequest(page, pageSize);
        String where =
                " FROM buddy_post b WHERE b.status='OPEN' AND (:category='' OR"
                    + " b.category=:category)";
        long total =
                jdbc.sql("SELECT COUNT(*)" + where)
                        .param("category", category)
                        .query(Long.class)
                        .single();
        var cards =
                jdbc.sql(
                                "SELECT b.*,1+(SELECT COUNT(*) FROM buddy_signup s WHERE"
                                    + " s.buddy_id=b.id AND s.status='JOINED') member_count"
                                        + where
                                        + " ORDER BY b.id DESC LIMIT :size OFFSET :offset")
                        .param("category", category)
                        .param("size", pageSize)
                        .param("offset", pagination.offset())
                        .query(
                                (rs, n) ->
                                        new Card(
                                                rs.getString("id"),
                                                rs.getString("user_id"),
                                                rs.getString("title"),
                                                rs.getString("description"),
                                                rs.getString("category"),
                                                rs.getString("campus_location"),
                                                rs.getObject("event_time", LocalDateTime.class),
                                                rs.getInt("max_members"),
                                                rs.getInt("member_count")))
                        .list();
        return ApiResponse.success(new PageResult<>(cards, total, page, pageSize));
    }

    private record Recruitment(long owner, int capacity, String groupId, String title) {}

    private Recruitment recruitment(long id, boolean lock) {
        return jdbc.sql(
                        "SELECT user_id,max_members,conversation_id,title FROM buddy_post WHERE"
                            + " id=? AND status='OPEN'"
                                + (lock ? " FOR UPDATE" : ""))
                .param(id)
                .query(
                        (rs, n) ->
                                new Recruitment(
                                        rs.getLong(1),
                                        rs.getInt(2),
                                        rs.getString(3),
                                        rs.getString(4)))
                .optional()
                .orElseThrow(() -> new ApiException(404, 40401, "招募不存在或已关闭"));
    }

    @PostMapping({"/{id}/signup", "/{id}/signups"})
    ApiResponse<?> signup(@PathVariable long id, @RequestBody(required = false) Note body) {
        long viewer = users.requireUserId();
        var post = recruitment(id, true);
        if (viewer == post.owner()) throw ApiException.invalid("发起者已在招募中");
        var members = joined(id);
        if (members.contains(viewer)) return ApiResponse.success(null);
        if (members.size() + 1 >= post.capacity()) throw ApiException.invalid("招募人数已满");
        String note =
                body == null || body.note() == null || body.note().isBlank()
                        ? null
                        : checked(body.note(), 200);
        jdbc.sql(
                        "INSERT INTO buddy_signup(buddy_id,user_id,note) VALUES(?,?,?) ON DUPLICATE"
                            + " KEY UPDATE status='JOINED',note=?")
                .params(Arrays.asList(id, viewer, note, note))
                .update();
        return ApiResponse.success(null);
    }

    private List<Long> joined(long id) {
        return jdbc.sql(
                        "SELECT user_id FROM buddy_signup WHERE buddy_id=? AND status='JOINED'"
                            + " ORDER BY user_id")
                .param(id)
                .query(Long.class)
                .list();
    }

    @PostMapping("/{id}/messages")
    ApiResponse<?> message(@PathVariable long id, @RequestBody Message message) {
        long viewer = users.requireUserId();
        recruitment(id, true);
        jdbc.sql("INSERT INTO buddy_message(buddy_id,user_id,content) VALUES(?,?,?)")
                .params(id, viewer, checked(message.content(), 200))
                .update();
        return ApiResponse.success(null);
    }

    @GetMapping("/{id}/messages")
    ApiResponse<?> messages(
            @PathVariable long id,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        users.requireUserId();
        recruitment(id, false);
        var pagination = new PageRequest(page, pageSize);
        return ApiResponse.success(
                jdbc.sql(
                                "SELECT id,user_id,content,created_at FROM buddy_message WHERE"
                                    + " buddy_id=? ORDER BY id DESC LIMIT ? OFFSET ?")
                        .params(id, pageSize, pagination.offset())
                        .query(
                                (rs, n) ->
                                        new Listing(
                                                rs.getString(1),
                                                rs.getString(2),
                                                rs.getString(3),
                                                rs.getObject(4, LocalDateTime.class)))
                        .list());
    }

    @PostMapping("/{id}/direct")
    ApiResponse<?> direct(@PathVariable long id) {
        long viewer = users.requireUserId();
        return ApiResponse.success(chats.openDirect(viewer, recruitment(id, false).owner()));
    }

    @PostMapping("/{id}/group")
    ApiResponse<?> group(@PathVariable long id) {
        long viewer = users.requireUserId();
        var post = recruitment(id, true);
        if (viewer != post.owner()) throw new ApiException(403, 40301, "仅发起者可拉群");
        String group = post.groupId();
        if (group == null) {
            group = chats.createGroup(viewer, post.title(), joined(id)).id();
            jdbc.sql("UPDATE buddy_post SET conversation_id=? WHERE id=?")
                    .params(group, id)
                    .update();
        }
        return ApiResponse.success(Map.of("conversationId", group));
    }
}
