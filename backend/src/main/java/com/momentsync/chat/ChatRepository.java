package com.momentsync.chat;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import com.momentsync.web.AuthorResponse;
import com.momentsync.web.PageRequest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

@Repository
class ChatRepository {
    private final JdbcClient jdbc;

    ChatRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Conversation> conversation(long id, boolean lock) {
        return jdbc.sql("SELECT * FROM chat_conversation WHERE id=:id" + (lock ? " FOR UPDATE" : ""))
                .param("id", id).query((rs, row) -> conversation(rs)).optional();
    }

    boolean insertDirectIfAbsent(String key) {
        // Insert before locking lookup: absent unique-key FOR UPDATE reads can deadlock disjoint pairs in one gap.
        // IGNORE only handles a duplicate canonical key; all other inserted values are valid server constants/defaults.
        return jdbc.sql("INSERT IGNORE INTO chat_conversation(type,direct_key) VALUES('DIRECT',:key)")
                .param("key", key).update() == 1;
    }

    Optional<Conversation> direct(String key) {
        return jdbc.sql("SELECT * FROM chat_conversation WHERE direct_key=:key FOR UPDATE")
                .param("key", key).query((rs, row) -> conversation(rs)).optional();
    }

    long create(String type, String key, String name, Long owner) {
        var keys = new GeneratedKeyHolder();
        jdbc.sql("INSERT INTO chat_conversation(type,direct_key,name,owner_id) VALUES(:type,:key,:name,:owner)")
                .param("type", type).param("key", key).param("name", name).param("owner", owner).update(keys, "id");
        return keys.getKey().longValue();
    }

    Optional<Membership> membership(long conversation, long user) {
        return membership(conversation, user, false);
    }

    Optional<Membership> membership(long conversation, long user, boolean lock) {
        return jdbc.sql("SELECT * FROM chat_member WHERE conversation_id=:conversation AND user_id=:user" + (lock ? " FOR UPDATE" : ""))
                .param("conversation", conversation).param("user", user)
                .query((rs, row) -> new Membership(rs.getLong("user_id"), rs.getString("role"),
                        rs.getLong("last_read_message_id"), rs.getLong("joined_after_message_id"))).optional();
    }

    List<ChatMember> roster(long conversation) {
        return jdbc.sql("""
                SELECT u.id,u.nickname,u.avatar_url,u.status,u.role account_role,m.role
                FROM chat_member m JOIN `user` u ON u.id=m.user_id
                WHERE m.conversation_id=:conversation ORDER BY u.id
                """).param("conversation", conversation)
                .query((rs, row) -> new ChatMember(author(rs), rs.getString("role"),
                        "ACTIVE".equals(rs.getString("status")) && List.of("USER", "ADMIN").contains(rs.getString("account_role")))).list();
    }

    List<Long> memberIds(long conversation) {
        return memberIds(conversation, false);
    }

    List<Long> memberIds(long conversation, boolean lock) {
        return jdbc.sql("SELECT user_id FROM chat_member WHERE conversation_id=:conversation ORDER BY user_id" + (lock ? " FOR UPDATE" : ""))
                .param("conversation", conversation).query(Long.class).list();
    }

    void addMember(long conversation, long user, String role, long floor) {
        jdbc.sql("""
                INSERT INTO chat_member(conversation_id,user_id,role,last_read_message_id,joined_after_message_id)
                VALUES(:conversation,:user,:role,:floor,:floor)
                """).param("conversation", conversation).param("user", user).param("role", role).param("floor", floor).update();
    }

    void removeMember(long conversation, long user) {
        jdbc.sql("DELETE FROM chat_member WHERE conversation_id=:conversation AND user_id=:user")
                .param("conversation", conversation).param("user", user).update();
    }

    void rename(long conversation, String name) {
        jdbc.sql("UPDATE chat_conversation SET name=:name WHERE id=:conversation")
                .param("conversation", conversation).param("name", name).update();
    }

    void transferOwner(long conversation, Long next) {
        jdbc.sql("UPDATE chat_conversation SET owner_id=:next WHERE id=:conversation")
                .param("conversation", conversation).param("next", next).update();
        if (next != null) {
            jdbc.sql("UPDATE chat_member SET role='OWNER' WHERE conversation_id=:conversation AND user_id=:next")
                    .param("conversation", conversation).param("next", next).update();
        }
    }

    boolean active(long user) {
        return jdbc.sql("SELECT COUNT(*) FROM `user` WHERE id=:user AND status='ACTIVE' AND role IN ('USER','ADMIN')")
                .param("user", user).query(Long.class).single() == 1;
    }

    long maxMessageLocked(long conversation) {
        return jdbc.sql("SELECT id FROM chat_message WHERE conversation_id=:conversation ORDER BY id DESC LIMIT 1 FOR UPDATE")
                .param("conversation", conversation).query(Long.class).optional().orElse(0L);
    }

    long insertMessage(long conversation, long sender, String type, String content, Long postId) {
        var keys = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO chat_message(conversation_id,sender_id,message_type,content,ref_post_id)
                VALUES(:conversation,:sender,:type,:content,:post)
                """).param("conversation", conversation).param("sender", sender).param("type", type)
                .param("content", content).param("post", postId).update(keys, "id");
        jdbc.sql("UPDATE chat_conversation SET last_message_at=CURRENT_TIMESTAMP WHERE id=:conversation")
                .param("conversation", conversation).update();
        return keys.getKey().longValue();
    }

    Optional<StoredMessage> message(long conversation, long id, long floor) {
        return message(conversation, id, floor, false);
    }

    Optional<StoredMessage> message(long conversation, long id, long floor, boolean lock) {
        return jdbc.sql("SELECT * FROM chat_message WHERE conversation_id=:conversation AND id=:id AND id>:floor" + (lock ? " FOR UPDATE" : ""))
                .param("conversation", conversation).param("id", id).param("floor", floor)
                .query((rs, row) -> message(rs)).optional();
    }

    List<StoredMessage> history(long conversation, long floor, long before, int limit) {
        return jdbc.sql("""
                SELECT * FROM chat_message WHERE conversation_id=:conversation AND id>:floor AND id<:before
                ORDER BY id DESC LIMIT :limit
                """).param("conversation", conversation).param("floor", floor).param("before", before).param("limit", limit)
                .query((rs, row) -> message(rs)).list();
    }

    List<StoredMessage> archive(long conversation, long floor, long before, java.time.LocalDate date, boolean images) {
        String sql = "SELECT * FROM chat_message WHERE conversation_id=:conversation AND id>:floor AND id<:before"
                + (date == null ? "" : " AND created_at>=:start AND created_at<:end")
                + (images ? " AND message_type='IMAGE'" : "")
                + " ORDER BY id DESC LIMIT 31";
        var query = jdbc.sql(sql).param("conversation", conversation).param("floor", floor).param("before", before);
        if (date != null) query.param("start", date.atStartOfDay()).param("end", date.plusDays(1).atStartOfDay());
        return query.query((rs, row) -> message(rs)).list();
    }

    Map<Long, StoredMessage> messages(Collection<Long> ids) {
        if (ids.isEmpty()) return Map.of();
        return jdbc.sql("SELECT * FROM chat_message WHERE id IN (:ids)").param("ids", ids)
                .query((rs, row) -> message(rs)).list().stream().collect(Collectors.toMap(StoredMessage::id, Function.identity()));
    }

    void markRead(long conversation, long user, long id) {
        jdbc.sql("""
                UPDATE chat_member SET last_read_message_id=GREATEST(last_read_message_id,:id)
                WHERE conversation_id=:conversation AND user_id=:user
                """).param("conversation", conversation).param("user", user).param("id", id).update();
    }

    // A locking inner read keeps the aggregate current even in a caller's older REPEATABLE READ transaction.
    long unreadLocked(long conversation, long user, Membership member) {
        return jdbc.sql("""
                SELECT COUNT(*) FROM (
                    SELECT id FROM chat_message WHERE conversation_id=:conversation
                    AND sender_id<>:user AND id>:floor FOR UPDATE
                ) current_unread
                """).param("conversation", conversation).param("user", user)
                .param("floor", Math.max(member.readId(), member.floor())).query(Long.class).single();
    }

    long unreadCount(long viewer) {
        return jdbc.sql("""
                SELECT COUNT(*) FROM chat_member m JOIN chat_message msg ON msg.conversation_id=m.conversation_id
                WHERE m.user_id=:viewer AND msg.sender_id<>:viewer
                AND msg.id>GREATEST(m.last_read_message_id,m.joined_after_message_id)
                """).param("viewer", viewer).query(Long.class).single();
    }

    long total(long viewer) {
        return jdbc.sql("SELECT COUNT(*) FROM chat_member WHERE user_id=:viewer")
                .param("viewer", viewer).query(Long.class).single();
    }

    List<ListRow> list(long viewer, PageRequest page) {
        return list(viewer, page, null);
    }

    List<ListRow> list(long viewer, PageRequest page, Long conversationId) {
        return list(viewer, page, conversationId, false);
    }

    long sentCountLocked(long conversation, long sender) {
        return jdbc.sql("SELECT COUNT(*) FROM (SELECT id FROM chat_message WHERE conversation_id=:conversation AND sender_id=:sender FOR UPDATE) sent_rows")
                .param("conversation", conversation).param("sender", sender).query(Long.class).single();
    }

    List<ListRow> list(long viewer, PageRequest page, Long conversationId, boolean lock) {
        return jdbc.sql("""
                SELECT c.*,p.id peer_id,p.nickname peer_nickname,p.avatar_url peer_avatar,p.status peer_status,p.role peer_role,
                (SELECT COUNT(*) FROM chat_message msg WHERE msg.conversation_id=c.id AND msg.sender_id<>:viewer
                 AND msg.id>GREATEST(m.last_read_message_id,m.joined_after_message_id)) unread_count,
                (SELECT COUNT(*) FROM chat_message msg WHERE msg.conversation_id=c.id AND msg.sender_id=:viewer) sent_by_viewer,
                (SELECT MAX(msg.id) FROM chat_message msg WHERE msg.conversation_id=c.id AND msg.id>m.joined_after_message_id) last_id
                FROM chat_member m JOIN chat_conversation c ON c.id=m.conversation_id
                LEFT JOIN chat_member other ON c.type='DIRECT' AND other.conversation_id=c.id AND other.user_id<>:viewer
                LEFT JOIN `user` p ON p.id=other.user_id
                WHERE m.user_id=:viewer AND (:conversationId IS NULL OR c.id=:conversationId)
                ORDER BY COALESCE(c.last_message_at,c.created_at) DESC,c.id DESC LIMIT :limit OFFSET :offset
                """ + (lock ? " FOR UPDATE" : "")).param("viewer", viewer).param("conversationId", conversationId).param("limit", page.pageSize()).param("offset", page.offset())
                .query((rs, row) -> new ListRow(conversation(rs), rs.getObject("peer_id") == null ? null :
                        new AuthorResponse(rs.getString("peer_id"), rs.getString("peer_nickname"), rs.getString("peer_avatar")),
                        "ACTIVE".equals(rs.getString("peer_status")) && List.of("USER", "ADMIN").contains(rs.getString("peer_role")),
                        rs.getLong("sent_by_viewer"),
                        rs.getLong("unread_count"), rs.getLong("last_id"))).list();
    }

    private static AuthorResponse author(ResultSet rs) throws SQLException {
        return new AuthorResponse(rs.getString("id"), rs.getString("nickname"), rs.getString("avatar_url"));
    }

    private static Conversation conversation(ResultSet rs) throws SQLException {
        return new Conversation(rs.getLong("id"), rs.getString("type"), rs.getString("direct_key"), rs.getString("name"),
                rs.getObject("owner_id") == null ? null : rs.getLong("owner_id"), rs.getString("avatar_url"));
    }

    private static StoredMessage message(ResultSet rs) throws SQLException {
        return new StoredMessage(rs.getLong("id"), rs.getLong("conversation_id"), rs.getLong("sender_id"), rs.getString("message_type"),
                rs.getString("content"), rs.getObject("ref_post_id") == null ? null : rs.getLong("ref_post_id"),
                rs.getTimestamp("created_at").toLocalDateTime());
    }

    record Conversation(long id, String type, String directKey, String name, Long owner, String avatar) {}
    record Membership(long userId, String role, long readId, long floor) {}
    record StoredMessage(long id, long conversationId, long sender, String type, String content, Long postId, LocalDateTime createdAt) {}
    record ListRow(Conversation conversation, AuthorResponse peer, boolean peerActive, long sentByViewer, long unread, long lastId) {}
}
