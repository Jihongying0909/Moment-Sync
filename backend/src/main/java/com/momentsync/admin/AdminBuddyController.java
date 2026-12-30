package com.momentsync.admin;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import com.momentsync.web.RequestValues;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/buddies")
@Transactional(readOnly = true)
class AdminBuddyController {
    private final JdbcClient jdbc;
    private final AdminAudit audit;
    private final CurrentUserProvider currentUser;

    AdminBuddyController(JdbcClient jdbc, AdminAudit audit, CurrentUserProvider currentUser) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.currentUser = currentUser;
    }

    @GetMapping
    ApiResponse<PageResult<Row>> list(
            @RequestParam(defaultValue = "") String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        String kw = RequestValues.limited(keyword, "关键词", 100);
        if (status != null && !status.isBlank()) {
            RequestValues.choice(status, "打卡项目状态", Set.of("OPEN", "CLOSED"));
        } else {
            status = null;
        }
        boolean hasCheckinTable = hasTable("buddy_checkin");
        boolean hasDaysCol = hasColumn("buddy_post", "target_days");
        String checkinCountExpr = hasCheckinTable
                ? "(SELECT COUNT(*) FROM buddy_checkin bc WHERE bc.buddy_id=b.id)"
                : "0";
        String focusExpr = hasCheckinTable
                ? "(SELECT COALESCE(SUM(bc.focus_minutes),0) FROM buddy_checkin bc WHERE bc.buddy_id=b.id)"
                : "0";
        String daysCols = hasDaysCol ? "b.cover_url,b.target_days,b.daily_minutes," : "NULL AS cover_url,7 AS target_days,45 AS daily_minutes,";

        PageResult<Row> res = new AdminPage("FROM buddy_post b JOIN `user` u ON u.id=b.user_id WHERE 1=1")
                .filter("status", status, "b.status=:status")
                .filter("keyword", kw.isEmpty() ? null : RequestValues.contains(kw),
                        "(b.title LIKE :keyword ESCAPE '!' OR b.description LIKE :keyword ESCAPE '!'"
                                + " OR b.campus_location LIKE :keyword ESCAPE '!' OR u.nickname LIKE :keyword ESCAPE '!')")
                .read(jdbc,
                        "b.id,b.title,b.description,b.category," + daysCols + "b.campus_location,b.max_members,"
                                + "b.conversation_id,b.status,b.user_id,u.nickname,b.created_at,"
                                + "1+(SELECT COUNT(*) FROM buddy_signup s WHERE s.buddy_id=b.id AND s.status='JOINED') AS member_count,"
                                + checkinCountExpr + " AS checkin_count,"
                                + focusExpr + " AS total_focus_minutes",
                        "b.created_at DESC,b.id DESC",
                        new PageRequest(page, pageSize),
                        (rs, r) -> new Row(
                                rs.getString("id"),
                                rs.getString("title"),
                                rs.getString("description"),
                                rs.getString("category"),
                                rs.getString("cover_url"),
                                rs.getString("campus_location"),
                                Math.max(rs.getInt("max_members"), rs.getInt("member_count")),
                                rs.getInt("member_count"),
                                rs.getInt("target_days"),
                                rs.getInt("daily_minutes"),
                                rs.getLong("checkin_count"),
                                rs.getLong("total_focus_minutes"),
                                rs.getObject("conversation_id") != null,
                                rs.getString("status"),
                                rs.getString("user_id"),
                                rs.getString("nickname"),
                                AdminPage.dateTime(rs, "created_at")));
        return ApiResponse.success(res);
    }

    @GetMapping("/{id}")
    ApiResponse<Detail> detail(@PathVariable long id) {
        RequestValues.positiveId(id);
        boolean hasCheckinTable = hasTable("buddy_checkin");
        boolean hasDaysCol = hasColumn("buddy_post", "target_days");
        String checkinCountExpr = hasCheckinTable
                ? "(SELECT COUNT(*) FROM buddy_checkin bc WHERE bc.buddy_id=b.id)"
                : "0";
        String focusExpr = hasCheckinTable
                ? "(SELECT COALESCE(SUM(bc.focus_minutes),0) FROM buddy_checkin bc WHERE bc.buddy_id=b.id)"
                : "0";
        String daysCols = hasDaysCol ? "b.cover_url,b.target_days,b.daily_minutes," : "NULL AS cover_url,7 AS target_days,45 AS daily_minutes,";

        Row base = jdbc.sql("SELECT b.id,b.title,b.description,b.category," + daysCols + "b.campus_location,b.max_members,"
                        + "b.conversation_id,b.status,b.user_id,u.nickname,b.created_at,"
                        + "1+(SELECT COUNT(*) FROM buddy_signup s WHERE s.buddy_id=b.id AND s.status='JOINED') AS member_count,"
                        + checkinCountExpr + " AS checkin_count,"
                        + focusExpr + " AS total_focus_minutes "
                        + "FROM buddy_post b JOIN `user` u ON u.id=b.user_id WHERE b.id=:id")
                .param("id", id)
                .query((rs, r) -> new Row(
                        rs.getString("id"),
                        rs.getString("title"),
                        rs.getString("description"),
                        rs.getString("category"),
                        rs.getString("cover_url"),
                        rs.getString("campus_location"),
                        Math.max(rs.getInt("max_members"), rs.getInt("member_count")),
                        rs.getInt("member_count"),
                        rs.getInt("target_days"),
                        rs.getInt("daily_minutes"),
                        rs.getLong("checkin_count"),
                        rs.getLong("total_focus_minutes"),
                        rs.getObject("conversation_id") != null,
                        rs.getString("status"),
                        rs.getString("user_id"),
                        rs.getString("nickname"),
                        AdminPage.dateTime(rs, "created_at")))
                .optional()
                .orElseThrow(() -> new ApiException(404, 40401, "结伴打卡项目不存在"));

        List<MemberItem> members = jdbc.sql("""
                        SELECT u.id, u.nickname, u.avatar_url, 'OWNER' AS role, NULL AS note
                        FROM buddy_post b JOIN `user` u ON u.id = b.user_id WHERE b.id = :id
                        UNION ALL
                        SELECT u.id, u.nickname, u.avatar_url, 'MEMBER' AS role, s.note
                        FROM buddy_signup s JOIN `user` u ON u.id = s.user_id
                        WHERE s.buddy_id = :id AND s.status = 'JOINED'
                        """)
                .param("id", id)
                .query((rs, r) -> new MemberItem(
                        rs.getString("id"), rs.getString("nickname"), rs.getString("avatar_url"),
                        rs.getString("role"), rs.getString("note")))
                .list();

        List<CheckinRow> checkins = hasCheckinTable
                ? jdbc.sql("""
                        SELECT c.id, c.user_id, u.nickname, c.checkin_date, c.content, c.image_url,
                               c.focus_minutes, c.post_id, c.created_at
                        FROM buddy_checkin c JOIN `user` u ON u.id = c.user_id
                        WHERE c.buddy_id = :id
                        ORDER BY c.checkin_date DESC, c.id DESC
                        LIMIT 20
                        """)
                        .param("id", id)
                        .query((rs, r) -> new CheckinRow(
                                rs.getString("id"),
                                rs.getString("user_id"),
                                rs.getString("nickname"),
                                String.valueOf(rs.getObject("checkin_date")),
                                rs.getString("content"),
                                rs.getString("image_url"),
                                rs.getInt("focus_minutes"),
                                rs.getObject("post_id") == null ? null : rs.getString("post_id"),
                                AdminPage.dateTime(rs, "created_at")))
                        .list()
                : List.of();

        return ApiResponse.success(new Detail(base, members, checkins));
    }

    @PatchMapping("/{id}/status")
    @Transactional
    ApiResponse<AdminStatus> updateStatus(@PathVariable long id, @RequestBody JsonNode body) {
        RequestValues.positiveId(id);
        String next = RequestValues.choice(RequestValues.text(body, "status", 20, true),
                "打卡项目状态", Set.of("OPEN", "CLOSED"));
        String previous = jdbc.sql("SELECT status FROM buddy_post WHERE id=:id FOR UPDATE")
                .param("id", id)
                .query(String.class)
                .optional()
                .orElseThrow(() -> new ApiException(404, 40401, "结伴打卡项目不存在"));
        if (!next.equals(previous)) {
            jdbc.sql("UPDATE buddy_post SET status=:status WHERE id=:id")
                    .param("status", next)
                    .param("id", id)
                    .update();
            audit.record(currentUser.requireUserId(), "BUDDY_STATUS", "BUDDY", id, previous + " → " + next);
        }
        return ApiResponse.success(new AdminStatus(id, next));
    }

    private boolean hasTable(String table) {
        String filter = "(table_schema = DATABASE() OR UPPER(table_schema) = 'PUBLIC')";
        return jdbc.sql("SELECT COUNT(*) FROM information_schema.tables WHERE " + filter + " AND LOWER(table_name)=:t")
                .param("t", table.toLowerCase())
                .query(Long.class)
                .single() > 0;
    }

    private boolean hasColumn(String table, String column) {
        String filter = "(table_schema = DATABASE() OR UPPER(table_schema) = 'PUBLIC')";
        return jdbc.sql("SELECT COUNT(*) FROM information_schema.columns WHERE " + filter
                        + " AND LOWER(table_name)=:t AND LOWER(column_name)=:c")
                .param("t", table.toLowerCase())
                .param("c", column.toLowerCase())
                .query(Long.class)
                .single() > 0;
    }

    record Row(String id, String title, String description, String category, String coverUrl,
               String campusLocation, int maxMembers, int memberCount, int targetDays, int dailyMinutes,
               long checkinCount, long totalFocusMinutes, boolean hasGroupChat, String status,
               String ownerId, String ownerNickname, String createdAt) {}
    record MemberItem(String userId, String nickname, String avatarUrl, String role, String note) {}
    record CheckinRow(String id, String userId, String nickname, String checkinDate, String content,
                      String imageUrl, int focusMinutes, String postId, String createdAt) {}
    record Detail(Row buddy, List<MemberItem> members, List<CheckinRow> checkins) {}
}
