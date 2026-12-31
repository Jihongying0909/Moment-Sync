package com.momentsync.social;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.chat.ChatConversations;
import com.momentsync.media.MediaAssets;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.*;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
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
    private final UserRelationshipService relationships;
    private final MediaAssets mediaAssets;
    private volatile boolean schemaReady = false;

    BuddyController(
            JdbcClient jdbc,
            CurrentUserProvider users,
            ChatConversations chats,
            ContentPolicy policy,
            UserRelationshipService relationships,
            MediaAssets mediaAssets) {
        this.jdbc = jdbc;
        this.users = users;
        this.chats = chats;
        this.policy = policy;
        this.relationships = relationships;
        this.mediaAssets = mediaAssets;
    }

    record Draft(
            String title,
            String description,
            String category,
            String coverUrl,
            String campusLocation,
            @JsonAlias("activityTime") String eventTime,
            @JsonAlias("capacity") Integer maxMembers,
            Integer targetDays,
            Integer dailyMinutes,
            Boolean createGroupChat,
            String groupChatName) {}

    record Signup(String userId, String note, String nickname, String avatarUrl) {}

    record Note(@JsonAlias("message") String note) {}

    record Message(String content) {}

    record CheckinDraft(
            String content,
            String imageUrl,
            Integer focusMinutes,
            Boolean syncToPost) {}

    record Participant(
            String userId,
            String nickname,
            String avatarUrl,
            String role,
            int checkinCount,
            int streakDays,
            int focusMinutes,
            boolean checkedInToday) {}

    record CheckinItem(
            String id,
            String userId,
            String nickname,
            String avatarUrl,
            LocalDate checkinDate,
            String content,
            String imageUrl,
            int focusMinutes,
            String postId,
            LocalDateTime createdAt) {}

    record Card(
            String id,
            String userId,
            String ownerNickname,
            String ownerAvatar,
            String title,
            String description,
            String category,
            String coverUrl,
            String campusLocation,
            LocalDateTime eventTime,
            int maxMembers,
            int memberCount,
            int targetDays,
            int dailyMinutes,
            boolean joined,
            boolean checkedInToday,
            int myStreakDays,
            int myFocusMinutes,
            int checkinCount,
            int todayCheckinCount,
            int totalFocusMinutes,
            boolean hasGroupChat,
            List<Participant> participants,
            List<String> recentCheckinPhotos) {}

    record Listing(
            String id,
            String userId,
            String nickname,
            String avatarUrl,
            String content,
            LocalDateTime createdAt) {}

    record PulseResponse(
            long activeRooms,
            long totalParticipants,
            long totalCheckins,
            long todayCheckins,
            long totalFocusMinutes,
            int myJoinedCount,
            int myCheckedTodayCount,
            int myPendingTodayCount,
            List<Card> myTodos,
            Map<String, Long> categoryCounts,
            List<Card> spotlights) {}

    private void ensureSchema() {
        if (schemaReady) return;
        String schemaFilter = "(table_schema = DATABASE() OR UPPER(table_schema) = 'PUBLIC')";
        long hasBuddy =
                jdbc.sql("SELECT COUNT(*) FROM information_schema.tables WHERE " + schemaFilter + " AND LOWER(table_name)='buddy_post'")
                        .query(Long.class)
                        .single();
        if (hasBuddy == 0) return;
        long hasCover =
                jdbc.sql("SELECT COUNT(*) FROM information_schema.columns WHERE " + schemaFilter + " AND LOWER(table_name)='buddy_post' AND LOWER(column_name)='cover_url'")
                        .query(Long.class)
                        .single();
        if (hasCover == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN cover_url VARCHAR(500) DEFAULT NULL").update();
        }
        long hasDays =
                jdbc.sql("SELECT COUNT(*) FROM information_schema.columns WHERE " + schemaFilter + " AND LOWER(table_name)='buddy_post' AND LOWER(column_name)='target_days'")
                        .query(Long.class)
                        .single();
        if (hasDays == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN target_days INT NOT NULL DEFAULT 7").update();
        }
        long hasMins =
                jdbc.sql("SELECT COUNT(*) FROM information_schema.columns WHERE " + schemaFilter + " AND LOWER(table_name)='buddy_post' AND LOWER(column_name)='daily_minutes'")
                        .query(Long.class)
                        .single();
        if (hasMins == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN daily_minutes INT NOT NULL DEFAULT 45").update();
        }
        long hasCheckin =
                jdbc.sql("SELECT COUNT(*) FROM information_schema.tables WHERE " + schemaFilter + " AND LOWER(table_name)='buddy_checkin'")
                        .query(Long.class)
                        .single();
        if (hasCheckin == 0) {
            jdbc.sql(
                            """
CREATE TABLE IF NOT EXISTS buddy_checkin (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  buddy_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  checkin_date DATE NOT NULL,
  content VARCHAR(300) NOT NULL,
  image_url VARCHAR(500) DEFAULT NULL,
  focus_minutes INT NOT NULL DEFAULT 25,
  post_id BIGINT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bchk_buddy FOREIGN KEY (buddy_id) REFERENCES buddy_post(id) ON DELETE CASCADE,
  CONSTRAINT fk_bchk_user FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
)
""")
                    .update();
        }
        schemaReady = true;
    }

    private String checked(String value, int max) {
        if (value == null || value.isBlank() || value.strip().length() > max)
            throw ApiException.invalid("文字为空或超长");
        policy.check(value.strip());
        return value.strip();
    }

    private String cleanUrl(String url) {
        if (url == null || url.isBlank()) return null;
        String trimmed = url.strip();
        if (trimmed.length() > 500) throw ApiException.invalid("图片地址超长");
        return trimmed;
    }

    private static String normalizeCategoryKey(String raw) {
        if (raw == null || raw.isBlank()) return "STUDY";
        String u = raw.strip().toUpperCase(Locale.ROOT);
        if (u.contains("READ") || raw.contains("阅读") || raw.contains("读书") || raw.contains("书摘")) return "READING";
        if (u.contains("STUDY") || raw.contains("自习") || raw.contains("学习") || raw.contains("考研") || raw.contains("背词") || raw.contains("期末")) return "STUDY";
        if (u.contains("SPORT") || u.contains("RUN") || raw.contains("运动") || raw.contains("夜跑") || raw.contains("跑步") || raw.contains("球")) return "SPORTS";
        if (u.contains("PHOTO") || raw.contains("约拍") || raw.contains("摄影") || raw.contains("寻景") || raw.contains("手账") || raw.contains("速写")) return "PHOTO";
        if (u.contains("SKILL") || u.contains("CODE") || raw.contains("竞赛") || raw.contains("算法") || raw.contains("口语") || raw.contains("大创") || raw.contains("比赛")) return "SKILL";
        if (u.contains("LIFE") || u.contains("FOOD") || u.contains("EVENT") || raw.contains("生活") || raw.contains("早起") || raw.contains("探店") || raw.contains("习惯") || raw.contains("弹唱")) return "LIFE";
        return u.length() <= 30 ? raw.strip() : "OTHER";
    }

    private static String fallbackCover(String category, long id) {
        String key = normalizeCategoryKey(category);
        String[] pool =
                switch (key) {
                    case "READING" -> new String[] {
                        "/uploads/scenery/buddy-photo-01.webp",
                        "/uploads/scenery/buddy-photo-02.webp",
                        "/uploads/scenery/buddy-photo-03.webp",
                        "/uploads/scenery/buddy-photo-04.webp"
                    };
                    case "STUDY" -> new String[] {
                        "/uploads/scenery/buddy-photo-05.webp",
                        "/uploads/scenery/buddy-photo-06.webp",
                        "/uploads/scenery/buddy-photo-07.webp",
                        "/uploads/scenery/buddy-photo-08.webp"
                    };
                    case "SPORTS" -> new String[] {
                        "/uploads/scenery/buddy-photo-09.webp",
                        "/uploads/scenery/buddy-photo-10.webp"
                    };
                    case "PHOTO" -> new String[] {
                        "/uploads/scenery/buddy-photo-11.webp",
                        "/uploads/scenery/buddy-photo-12.webp"
                    };
                    case "SKILL" -> new String[] {
                        "/uploads/scenery/buddy-photo-13.webp",
                        "/uploads/scenery/buddy-photo-14.webp"
                    };
                    default -> new String[] {
                        "/uploads/scenery/buddy-photo-15.webp",
                        "/uploads/scenery/buddy-photo-16.webp"
                    };
                };
        int idx = (int) (Math.abs(id) % pool.length);
        return pool[idx];
    }

    private static int computeStreak(Set<LocalDate> days, LocalDate today) {
        if (days == null || days.isEmpty()) return 0;
        LocalDate cursor = days.contains(today) ? today : (days.contains(today.minusDays(1)) ? today.minusDays(1) : null);
        if (cursor == null) {
            // Also compute consecutive streak from most recent check-in day so historical study pacts show earned streak
            cursor = Collections.max(days);
            if (cursor.isBefore(today.minusDays(14))) return 0;
        }
        int streak = 0;
        while (days.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    @PostMapping
    ApiResponse<?> create(@RequestBody Draft draft) {
        ensureSchema();
        long viewer = users.requireUserId();
        int capacity = draft.maxMembers() == null ? 4 : draft.maxMembers();
        if (capacity < 2 || capacity > 50) throw ApiException.invalid("招募人数须为 2–50 人（含发起者）");
        int targetDays = draft.targetDays() == null ? 7 : draft.targetDays();
        if (targetDays < 1 || targetDays > 365) throw ApiException.invalid("目标打卡天数须为 1–365 天");
        int dailyMinutes = draft.dailyMinutes() == null ? 45 : draft.dailyMinutes();
        if (dailyMinutes < 5 || dailyMinutes > 720) throw ApiException.invalid("每日目标时长须为 5–720 分钟");
        String category =
                draft.category() == null || draft.category().isBlank()
                        ? "STUDY"
                        : checked(draft.category(), 30);
        String cleanTitle = checked(draft.title(), 100);
        var key = new GeneratedKeyHolder();
        jdbc.sql(
                        """
INSERT INTO buddy_post(user_id,title,description,category,cover_url,campus_location,event_time,max_members,target_days,daily_minutes)
VALUES(?,?,?,?,?,?,?,?,?,?)
""")
                .params(
                        Arrays.asList(
                                viewer,
                                cleanTitle,
                                draft.description() == null || draft.description().isBlank()
                                        ? ""
                                        : checked(draft.description(), 500),
                                category,
                                cleanUrl(draft.coverUrl()),
                                draft.campusLocation() == null || draft.campusLocation().isBlank()
                                        ? null
                                        : checked(draft.campusLocation(), 100),
                                eventTime(draft.eventTime()),
                                capacity,
                                targetDays,
                                dailyMinutes))
                .update(key, "id");
        String buddyId = Objects.requireNonNull(key.getKey()).toString();
        if (Boolean.TRUE.equals(draft.createGroupChat())) {
            String defaultGroupName = "【打卡群】" + cleanTitle;
            if (defaultGroupName.codePointCount(0, defaultGroupName.length()) > 100) {
                defaultGroupName = cleanTitle;
            }
            String groupName =
                    draft.groupChatName() == null || draft.groupChatName().isBlank()
                            ? defaultGroupName
                            : checked(draft.groupChatName(), 100);
            String convId = chats.ensureBuddyGroup(viewer, groupName, List.of());
            jdbc.sql("UPDATE buddy_post SET conversation_id=? WHERE id=?")
                    .params(Long.parseLong(convId), Long.parseLong(buddyId))
                    .update();
            return ApiResponse.success(
                    Map.of("id", buddyId, "hasGroupChat", true, "conversationId", convId));
        }
        return ApiResponse.success(Map.of("id", buddyId, "hasGroupChat", false));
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

    private List<Participant> buildParticipants(long buddyId, long ownerId, List<Long> joinedMembers, LocalDate today) {
        List<Long> allIds = new ArrayList<>(1 + joinedMembers.size());
        allIds.add(ownerId);
        for (long m : joinedMembers) if (!allIds.contains(m)) allIds.add(m);

        Map<Long, String[]> profiles = new HashMap<>();
        jdbc.sql("SELECT id, nickname, avatar_url FROM `user` WHERE id IN (:ids)")
                .param("ids", allIds)
                .query(
                        (rs, n) -> {
                            profiles.put(rs.getLong(1), new String[] {rs.getString(2), rs.getString(3)});
                            return null;
                        })
                .list();

        Map<Long, Set<LocalDate>> datesByUser = new HashMap<>();
        Map<Long, Integer> countByUser = new HashMap<>();
        Map<Long, Integer> minsByUser = new HashMap<>();
        jdbc.sql("SELECT user_id, checkin_date, focus_minutes FROM buddy_checkin WHERE buddy_id=?")
                .param(buddyId)
                .query(
                        (rs, n) -> {
                            long uid = rs.getLong(1);
                            LocalDate d = rs.getObject(2, LocalDate.class);
                            int mins = rs.getInt(3);
                            if (d != null) datesByUser.computeIfAbsent(uid, k -> new HashSet<>()).add(d);
                            countByUser.merge(uid, 1, Integer::sum);
                            minsByUser.merge(uid, Math.max(0, mins), Integer::sum);
                            return null;
                        })
                .list();

        List<Participant> list = new ArrayList<>(allIds.size());
        for (long uid : allIds) {
            String[] meta = profiles.getOrDefault(uid, new String[] {"同学 " + uid, null});
            Set<LocalDate> days = datesByUser.getOrDefault(uid, Set.of());
            list.add(
                    new Participant(
                            Long.toString(uid),
                            meta[0],
                            meta[1],
                            uid == ownerId ? "OWNER" : "MEMBER",
                            countByUser.getOrDefault(uid, 0),
                            computeStreak(days, today),
                            minsByUser.getOrDefault(uid, 0),
                            days.contains(today)));
        }
        list.sort(
                Comparator.comparingInt(Participant::checkinCount)
                        .reversed()
                        .thenComparing(Comparator.comparingInt(Participant::focusMinutes).reversed())
                        .thenComparing(p -> "OWNER".equals(p.role()) ? 0 : 1));
        return list;
    }

    @GetMapping("/pulse")
    @Transactional(readOnly = true)
    ApiResponse<?> pulse() {
        ensureSchema();
        long viewer = users.requireUserId();
        LocalDate today = LocalDate.now();
        long activeRooms =
                jdbc.sql("SELECT COUNT(*) FROM buddy_post WHERE status='OPEN'")
                        .query(Long.class)
                        .single();
        long totalParticipants =
                activeRooms
                        + jdbc.sql(
                                        "SELECT COUNT(*) FROM buddy_signup s JOIN buddy_post b ON"
                                            + " b.id=s.buddy_id WHERE b.status='OPEN' AND"
                                            + " s.status='JOINED'")
                                .query(Long.class)
                                .single();
        long totalCheckins =
                jdbc.sql("SELECT COUNT(*) FROM buddy_checkin").query(Long.class).single();
        long todayCheckins =
                jdbc.sql("SELECT COUNT(*) FROM buddy_checkin WHERE checkin_date=?")
                        .param(today)
                        .query(Long.class)
                        .single();
        long totalFocusMinutes =
                jdbc.sql("SELECT COALESCE(SUM(focus_minutes),0) FROM buddy_checkin")
                        .query(Long.class)
                        .single();
        Map<String, Long> categoryCounts = new LinkedHashMap<>();
        jdbc.sql("SELECT category, COUNT(*) FROM buddy_post WHERE status='OPEN' GROUP BY category")
                .query(
                        (rs, n) -> {
                            String key = normalizeCategoryKey(rs.getString(1));
                            categoryCounts.merge(key, rs.getLong(2), Long::sum);
                            return null;
                        })
                .list();
        List<Card> allHot = queryCards(viewer, "", "", 1, 50, true);
        List<Card> myTodos =
                allHot.stream()
                        .filter(Card::joined)
                        .sorted(
                                Comparator.comparing(Card::checkedInToday)
                                        .thenComparing(
                                                Comparator.comparingInt(Card::myStreakDays)
                                                        .reversed()))
                        .toList();
        int myJoinedCount = myTodos.size();
        int myCheckedTodayCount = (int) myTodos.stream().filter(Card::checkedInToday).count();
        int myPendingTodayCount = myJoinedCount - myCheckedTodayCount;
        List<Card> spotlights = new ArrayList<>();
        for (Card c : allHot) {
            if (!c.joined() && spotlights.size() < 3) spotlights.add(c);
        }
        for (Card c : allHot) {
            if (spotlights.size() >= 3) break;
            if (spotlights.stream().noneMatch(s -> s.id().equals(c.id()))) spotlights.add(c);
        }
        return ApiResponse.success(
                new PulseResponse(
                        activeRooms,
                        totalParticipants,
                        totalCheckins,
                        todayCheckins,
                        totalFocusMinutes,
                        myJoinedCount,
                        myCheckedTodayCount,
                        myPendingTodayCount,
                        myTodos,
                        categoryCounts,
                        spotlights));
    }

    @GetMapping("/{id}")
    ApiResponse<?> detail(@PathVariable long id) {
        ensureSchema();
        long viewer = users.requireUserId();
        var post = recruitment(id, false);
        var members = joined(id);
        LocalDate today = LocalDate.now();
        List<Participant> leaderboard = buildParticipants(id, post.owner(), members, today);
        int checkinCount = leaderboard.stream().mapToInt(Participant::checkinCount).sum();
        int todayCheckinCount = (int) leaderboard.stream().filter(Participant::checkedInToday).count();
        int totalFocusMinutes = leaderboard.stream().mapToInt(Participant::focusMinutes).sum();
        Participant mine =
                leaderboard.stream()
                        .filter(p -> p.userId().equals(Long.toString(viewer)))
                        .findFirst()
                        .orElse(null);

        List<CheckinItem> checkins =
                jdbc.sql(
                                """
SELECT c.id, c.user_id, u.nickname, u.avatar_url, c.checkin_date, c.content, c.image_url, c.focus_minutes, c.post_id, c.created_at
FROM buddy_checkin c JOIN `user` u ON u.id=c.user_id
WHERE c.buddy_id=?
ORDER BY c.checkin_date DESC, c.id DESC
LIMIT 30
""")
                        .param(id)
                        .query(
                                (rs, n) ->
                                        new CheckinItem(
                                                rs.getString(1),
                                                rs.getString(2),
                                                rs.getString(3),
                                                rs.getString(4),
                                                rs.getObject(5, LocalDate.class),
                                                rs.getString(6),
                                                rs.getString(7),
                                                rs.getInt(8),
                                                rs.getObject(9) == null ? null : rs.getString(9),
                                                rs.getObject(10, LocalDateTime.class)))
                        .list();

        var result =
                jdbc.sql(
                                """
SELECT b.title,b.description,b.category,b.cover_url,b.campus_location,b.event_time,
       b.target_days,b.daily_minutes,u.nickname,u.avatar_url
FROM buddy_post b JOIN `user` u ON u.id=b.user_id
WHERE b.id=?
""")
                        .param(id)
                        .query(
                                (rs, n) -> {
                                    Map<String, Object> detail = new LinkedHashMap<>();
                                    String category = rs.getString(3);
                                    String cover = rs.getString(4);
                                    int targetDays = Math.max(1, rs.getInt(7));
                                    int dailyMinutes = Math.max(5, rs.getInt(8));
                                    int signupCount = members.size() + 1;
                                    detail.put("id", Long.toString(id));
                                    detail.put("userId", Long.toString(post.owner()));
                                    detail.put("ownerNickname", rs.getString(9));
                                    detail.put("ownerAvatar", rs.getString(10));
                                    detail.put("title", rs.getString(1));
                                    detail.put("description", rs.getString(2));
                                    detail.put("category", category);
                                    detail.put("categoryKey", normalizeCategoryKey(category));
                                    detail.put("coverUrl", (cover == null || cover.isBlank()) ? fallbackCover(category, id) : cover);
                                    detail.put("campusLocation", rs.getString(5));
                                    detail.put("eventTime", rs.getObject(6, LocalDateTime.class));
                                    detail.put("signupCount", signupCount);
                                    detail.put("capacity", Math.max(post.capacity(), signupCount));
                                    detail.put("targetDays", targetDays);
                                    detail.put("dailyMinutes", dailyMinutes);
                                    detail.put("hasGroupChat", post.groupId() != null);
                                    detail.put("conversationId", post.groupId());
                                    detail.put("joined", viewer == post.owner() || members.contains(viewer));
                                    detail.put("checkedInToday", mine != null && mine.checkedInToday());
                                    detail.put("myCheckinCount", mine == null ? 0 : mine.checkinCount());
                                    detail.put("myStreakDays", mine == null ? 0 : mine.streakDays());
                                    detail.put("myFocusMinutes", mine == null ? 0 : mine.focusMinutes());
                                    detail.put("checkinCount", checkinCount);
                                    detail.put("todayCheckinCount", todayCheckinCount);
                                    detail.put("totalFocusMinutes", totalFocusMinutes);
                                    detail.put("targetTotalCheckins", Math.max(signupCount, 1) * targetDays);
                                    detail.put("leaderboard", leaderboard);
                                    detail.put("participants", leaderboard);
                                    detail.put("checkins", checkins);
                                    return detail;
                                })
                        .single();
        if (viewer == post.owner()) {
            result.put(
                    "signups",
                    jdbc.sql(
                                    """
SELECT s.user_id, s.note, u.nickname, u.avatar_url
FROM buddy_signup s JOIN `user` u ON u.id=s.user_id
WHERE s.buddy_id=? AND s.status='JOINED'
ORDER BY s.id
""")
                            .param(id)
                            .query((rs, n) -> new Signup(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)))
                            .list());
        }
        return ApiResponse.success(result);
    }

    private List<Card> queryCards(
            long viewer, String category, String keyword, int page, int pageSize, boolean hotOrder) {
        var pagination = new PageRequest(page, pageSize);
        LocalDate today = LocalDate.now();
        String normCat = (category == null || category.isBlank()) ? "" : category.strip();
        String kw = (keyword == null || keyword.isBlank()) ? "" : "%" + keyword.strip() + "%";
        String order =
                hotOrder
                        ? " ORDER BY (SELECT COUNT(*) FROM buddy_checkin c WHERE c.buddy_id=b.id)"
                            + " DESC, member_count DESC, b.id DESC"
                        : " ORDER BY b.id DESC";
        String sql =
                """
SELECT b.*, u.nickname AS owner_nickname, u.avatar_url AS owner_avatar,
       1+(SELECT COUNT(*) FROM buddy_signup s WHERE s.buddy_id=b.id AND s.status='JOINED') AS member_count
FROM buddy_post b JOIN `user` u ON u.id=b.user_id
WHERE b.status='OPEN'
  AND (:kw='' OR b.title LIKE :kw OR b.description LIKE :kw OR b.campus_location LIKE :kw)
"""
                        + order;

        var rawRows =
                jdbc.sql(sql)
                        .param("kw", kw)
                        .query(
                                (rs, n) -> {
                                    long bid = rs.getLong("id");
                                    long ownerId = rs.getLong("user_id");
                                    String cat = rs.getString("category");
                                    String cover = rs.getString("cover_url");
                                    return new Object[] {
                                        bid,
                                        ownerId,
                                        rs.getString("owner_nickname"),
                                        rs.getString("owner_avatar"),
                                        rs.getString("title"),
                                        rs.getString("description"),
                                        cat,
                                        (cover == null || cover.isBlank()) ? fallbackCover(cat, bid) : cover,
                                        rs.getString("campus_location"),
                                        rs.getObject("event_time", LocalDateTime.class),
                                        Math.max(rs.getInt("max_members"), rs.getInt("member_count")),
                                        rs.getInt("member_count"),
                                        Math.max(1, rs.getInt("target_days")),
                                        Math.max(5, rs.getInt("daily_minutes")),
                                        rs.getObject("conversation_id") != null
                                    };
                                })
                        .list();

        List<Object[]> filtered =
                normCat.isEmpty()
                        ? rawRows
                        : rawRows.stream()
                                .filter(
                                        r -> {
                                            String rowCat = (String) r[6];
                                            return normCat.equalsIgnoreCase(rowCat)
                                                    || normalizeCategoryKey(normCat)
                                                            .equalsIgnoreCase(normalizeCategoryKey(rowCat));
                                        })
                                .toList();

        List<Object[]> pageSlice =
                filtered.stream().skip(pagination.offset()).limit(pageSize).toList();
        List<Card> cards = new ArrayList<>(pageSlice.size());
        for (Object[] r : pageSlice) {
            long bid = (Long) r[0];
            long ownerId = (Long) r[1];
            List<Long> members = joined(bid);
            List<Participant> participants = buildParticipants(bid, ownerId, members, today);
            int checkinCount = participants.stream().mapToInt(Participant::checkinCount).sum();
            int todayCount = (int) participants.stream().filter(Participant::checkedInToday).count();
            int totalMins = participants.stream().mapToInt(Participant::focusMinutes).sum();
            boolean viewerJoined = viewer == ownerId || members.contains(viewer);
            Participant viewerPart =
                    participants.stream()
                            .filter(p -> p.userId().equals(Long.toString(viewer)))
                            .findFirst()
                            .orElse(null);
            boolean viewerCheckedToday = viewerPart != null && viewerPart.checkedInToday();
            int viewerStreak = viewerPart == null ? 0 : viewerPart.streakDays();
            int viewerMins = viewerPart == null ? 0 : viewerPart.focusMinutes();
            List<String> photos =
                    jdbc.sql(
                                    "SELECT image_url FROM buddy_checkin WHERE buddy_id=? AND"
                                        + " image_url IS NOT NULL AND image_url<>'' ORDER BY id"
                                        + " DESC LIMIT 15")
                            .param(bid)
                            .query(String.class)
                            .list()
                            .stream()
                            .distinct()
                            .limit(3)
                            .toList();
            cards.add(
                    new Card(
                            Long.toString(bid),
                            Long.toString(ownerId),
                            (String) r[2],
                            (String) r[3],
                            (String) r[4],
                            (String) r[5],
                            (String) r[6],
                            (String) r[7],
                            (String) r[8],
                            (LocalDateTime) r[9],
                            (Integer) r[10],
                            (Integer) r[11],
                            (Integer) r[12],
                            (Integer) r[13],
                            viewerJoined,
                            viewerCheckedToday,
                            viewerStreak,
                            viewerMins,
                            checkinCount,
                            todayCount,
                            totalMins,
                            (Boolean) r[14],
                            participants.stream().limit(6).toList(),
                            photos));
        }
        return cards;
    }

    @GetMapping
    ApiResponse<?> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(defaultValue = "") String category,
            @RequestParam(defaultValue = "") String keyword) {
        ensureSchema();
        long viewer = users.requireUserId();
        var pagination = new PageRequest(page, pageSize);
        String normCat = (category == null || category.isBlank()) ? "" : category.strip();
        String kw = (keyword == null || keyword.isBlank()) ? "" : "%" + keyword.strip() + "%";
        List<String> allCats =
                jdbc.sql(
                                "SELECT category FROM buddy_post b WHERE b.status='OPEN' AND (:kw=''"
                                    + " OR b.title LIKE :kw OR b.description LIKE :kw OR"
                                    + " b.campus_location LIKE :kw)")
                        .param("kw", kw)
                        .query(String.class)
                        .list();
        long total =
                normCat.isEmpty()
                        ? allCats.size()
                        : allCats.stream()
                                .filter(
                                        c ->
                                                normCat.equalsIgnoreCase(c)
                                                        || normalizeCategoryKey(normCat)
                                                                .equalsIgnoreCase(normalizeCategoryKey(c)))
                                .count();
        List<Card> cards = queryCards(viewer, normCat, keyword, pagination.page(), pagination.pageSize(), false);
        return ApiResponse.success(new PageResult<>(cards, total, page, pageSize));
    }

    private record Recruitment(
            long owner,
            int capacity,
            String groupId,
            String title,
            String campusLocation,
            int dailyMinutes) {}

    private Recruitment recruitment(long id, boolean lock) {
        ensureSchema();
        return jdbc.sql(
                        "SELECT user_id,max_members,conversation_id,title,campus_location,daily_minutes"
                            + " FROM buddy_post WHERE id=? AND status='OPEN'"
                                + (lock ? " FOR UPDATE" : ""))
                .param(id)
                .query(
                        (rs, n) ->
                                new Recruitment(
                                        rs.getLong(1),
                                        rs.getInt(2),
                                        rs.getString(3),
                                        rs.getString(4),
                                        rs.getString(5),
                                        Math.max(5, rs.getInt(6))))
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
        if (post.groupId() != null) {
            ensureGroupMember(Long.parseLong(post.groupId()), viewer);
        }
        return ApiResponse.success(null);
    }

    @DeleteMapping({"/{id}/signup", "/{id}/signups/me"})
    ApiResponse<?> leave(@PathVariable long id) {
        long viewer = users.requireUserId();
        var post = recruitment(id, true);
        if (viewer == post.owner()) {
            throw ApiException.invalid("发起人不能退出自己的打卡项目，如需停用可选择结束项目");
        }
        int updated =
                jdbc.sql(
                                "UPDATE buddy_signup SET status='LEFT' WHERE buddy_id=? AND"
                                    + " user_id=? AND status='JOINED'")
                        .params(id, viewer)
                        .update();
        if (updated > 0 && post.groupId() != null) {
            jdbc.sql(
                            "DELETE FROM chat_member WHERE conversation_id=? AND user_id=? AND"
                                + " role<>'OWNER'")
                    .params(Long.parseLong(post.groupId()), viewer)
                    .update();
        }
        return ApiResponse.success(Map.of("joined", false));
    }

    @DeleteMapping("/{id}")
    ApiResponse<?> close(@PathVariable long id) {
        long viewer = users.requireUserId();
        var post = recruitment(id, true);
        if (viewer != post.owner()) {
            throw new ApiException(403, 40301, "仅发起人可结束该结伴打卡项目");
        }
        jdbc.sql("UPDATE buddy_post SET status='CLOSED' WHERE id=?").param(id).update();
        return ApiResponse.success(Map.of("closed", true));
    }

    @PostMapping("/{id}/checkins")
    ApiResponse<?> checkin(@PathVariable long id, @RequestBody CheckinDraft draft) {
        ensureSchema();
        long viewer = users.requireUserId();
        var post = recruitment(id, true);
        var members = joined(id);
        if (viewer != post.owner() && !members.contains(viewer)) {
            throw new ApiException(403, 40301, "请先报名加入结伴小队再打卡");
        }
        String content = checked(draft.content(), 300);
        String imageUrl = cleanUrl(draft.imageUrl());
        if (imageUrl != null) {
            imageUrl = mediaAssets.authorizeReference(imageUrl, viewer, "IMAGE", false, null);
        }
        int focusMinutes =
                draft.focusMinutes() == null ? post.dailyMinutes() : draft.focusMinutes();
        if (focusMinutes < 1 || focusMinutes > 720) {
            throw ApiException.invalid("专注打卡时长须为 1–720 分钟");
        }
        LocalDate today = LocalDate.now();
        Long syncedPostId = null;
        if (Boolean.TRUE.equals(draft.syncToPost())) {
            var postKey = new GeneratedKeyHolder();
            String postTitle = "【结伴打卡】" + post.title();
            if (postTitle.length() > 100) postTitle = postTitle.substring(0, 100);
            jdbc.sql(
                            """
INSERT INTO post(user_id,title,content,mood,campus_location,event_date,visibility,status)
VALUES(?,?,?,?,?,?,'PUBLIC','PUBLISHED')
""")
                    .params(
                            Arrays.asList(
                                    viewer,
                                    postTitle,
                                    content + "（专注 " + focusMinutes + " 分钟）",
                                    "充实",
                                    post.campusLocation(),
                                    today))
                    .update(postKey, "id");
            syncedPostId = Objects.requireNonNull(postKey.getKey()).longValue();
            if (imageUrl != null) {
                jdbc.sql(
                                "INSERT INTO post_media(post_id,media_type,media_url,sort_order)"
                                    + " VALUES(?,'IMAGE',?,0)")
                        .params(syncedPostId, imageUrl)
                        .update();
            }
        }
        var key = new GeneratedKeyHolder();
        jdbc.sql(
                        """
INSERT INTO buddy_checkin(buddy_id,user_id,checkin_date,content,image_url,focus_minutes,post_id)
VALUES(?,?,?,?,?,?,?)
""")
                .params(
                        Arrays.asList(
                                id, viewer, today, content, imageUrl, focusMinutes, syncedPostId))
                .update(key, "id");
        List<Participant> leaderboard = buildParticipants(id, post.owner(), members, today);
        Participant mine =
                leaderboard.stream()
                        .filter(p -> p.userId().equals(Long.toString(viewer)))
                        .findFirst()
                        .orElse(null);
        int checkinCount = leaderboard.stream().mapToInt(Participant::checkinCount).sum();
        int totalFocusMinutes = leaderboard.stream().mapToInt(Participant::focusMinutes).sum();
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("id", Objects.requireNonNull(key.getKey()).toString());
        resp.put("checkinDate", today.toString());
        resp.put("postId", syncedPostId == null ? null : syncedPostId.toString());
        resp.put("streakDays", mine == null ? 1 : mine.streakDays());
        resp.put("checkinCount", checkinCount);
        resp.put("totalFocusMinutes", totalFocusMinutes);
        return ApiResponse.success(resp);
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
                                """
SELECT m.id, m.user_id, u.nickname, u.avatar_url, m.content, m.created_at
FROM buddy_message m JOIN `user` u ON u.id=m.user_id
WHERE m.buddy_id=?
ORDER BY m.id DESC
LIMIT ? OFFSET ?
""")
                        .params(id, pageSize, pagination.offset())
                        .query(
                                (rs, n) ->
                                        new Listing(
                                                rs.getString(1),
                                                rs.getString(2),
                                                rs.getString(3),
                                                rs.getString(4),
                                                rs.getString(5),
                                                rs.getObject(6, LocalDateTime.class)))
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
        var members = joined(id);
        String group = post.groupId();
        if (viewer != post.owner()) {
            if (group == null || !members.contains(viewer)) {
                throw new ApiException(403, 40301, "仅发起者可拉群");
            }
            ensureGroupMember(Long.parseLong(group), viewer);
            return ApiResponse.success(Map.of("conversationId", group));
        }
        if (group == null) {
            String defaultGroupName = "【打卡群】" + post.title();
            if (defaultGroupName.codePointCount(0, defaultGroupName.length()) > 100) {
                defaultGroupName = post.title();
            }
            group = chats.ensureBuddyGroup(viewer, defaultGroupName, members);
            jdbc.sql("UPDATE buddy_post SET conversation_id=? WHERE id=?")
                    .params(Long.parseLong(group), id)
                    .update();
        } else {
            long convId = Long.parseLong(group);
            for (long m : members) ensureGroupMember(convId, m);
        }
        return ApiResponse.success(Map.of("conversationId", group));
    }

    private void ensureGroupMember(long conversationId, long userId) {
        long exists =
                jdbc.sql("SELECT COUNT(*) FROM chat_member WHERE conversation_id=? AND user_id=?")
                        .params(conversationId, userId)
                        .query(Long.class)
                        .single();
        if (exists == 0) {
            long lastMsg =
                    jdbc.sql("SELECT COALESCE(MAX(id),0) FROM chat_message WHERE conversation_id=?")
                            .param(conversationId)
                            .query(Long.class)
                            .single();
            jdbc.sql(
                            "INSERT INTO chat_member(conversation_id,user_id,role,last_read_message_id,joined_after_message_id)"
                                + " VALUES(?,?,'MEMBER',?,?)")
                    .params(conversationId, userId, lastMsg, lastMsg)
                    .update();
        }
    }
}
