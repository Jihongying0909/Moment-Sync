package com.momentsync.memory;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.media.MediaAssets;
import com.momentsync.moderation.ContentPolicy;
import com.momentsync.post.PostViews;
import com.momentsync.user.UserLocks;
import com.momentsync.user.UserRelationshipService;
import com.momentsync.web.ApiException;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
public class StoryService {
    private final NamedParameterJdbcTemplate jdbc;
    private final PostViews posts;
    private final MediaAssets assets;
    private final ContentPolicy policy;
    private final UserLocks locks;
    private final UserRelationshipService relationships;

    StoryService(
            NamedParameterJdbcTemplate jdbc,
            PostViews posts,
            MediaAssets assets,
            ContentPolicy policy,
            UserLocks locks,
            UserRelationshipService relationships) {
        this.jdbc = jdbc;
        this.posts = posts;
        this.assets = assets;
        this.policy = policy;
        this.locks = locks;
        this.relationships = relationships;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(long viewer) {
        return jdbc
                .queryForList(
                        "SELECT s.id FROM story_collection s WHERE "
                                + StoryVisibility.READABLE
                                + " AND (s.owner_id=:viewer OR ("
                                + StoryVisibility.COLLABORATOR
                                + ")) ORDER BY s.updated_at DESC,s.id DESC",
                        Map.of("viewer", viewer),
                        Long.class)
                .stream()
                .map(id -> detail(id, viewer))
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(long id, long viewer) {
        var rows =
                jdbc.query(
                        "SELECT s.*,u.nickname,u.avatar_url FROM story_collection s JOIN `user` u"
                            + " ON u.id=s.owner_id WHERE s.id=:id AND "
                                + StoryVisibility.READABLE,
                        Map.of("id", id, "viewer", viewer),
                        (rs, n) -> {
                            var out = new LinkedHashMap<String, Object>();
                            long owner = rs.getLong("owner_id");
                            out.put("id", Long.toString(id));
                            out.put("ownerId", Long.toString(owner));
                            var author = new LinkedHashMap<String, Object>();
                            author.put("id", Long.toString(owner));
                            author.put("nickname", rs.getString("nickname"));
                            author.put("avatarUrl", rs.getString("avatar_url"));
                            out.put("owner", author);
                            out.put("title", rs.getString("title"));
                            out.put("description", rs.getString("description"));
                            out.put("visibility", rs.getString("visibility"));
                            String cover = rs.getString("cover_url");
                            out.put(
                                    "coverUrl",
                                    cover == null ? null : assets.readUrl(cover, viewer, "S", id));
                            out.put(
                                    "createdAt",
                                    Inputs.format(rs.getObject("created_at", LocalDateTime.class)));
                            out.put(
                                    "updatedAt",
                                    Inputs.format(rs.getObject("updated_at", LocalDateTime.class)));
                            out.put("isOwner", owner == viewer);
                            out.put("canEdit", owner == viewer);
                            out.put("canManage", owner == viewer);
                            return out;
                        });
        if (rows.isEmpty()) throw Inputs.missing();
        var out = rows.get(0);
        var collaborators =
                jdbc.query(
                        "SELECT u.id,u.nickname,u.avatar_url FROM story_collaborator c JOIN `user`"
                            + " u ON u.id=c.user_id JOIN story_collection s ON s.id=c.story_id"
                            + " WHERE c.story_id=:id AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM"
                            + " friendship f WHERE f.user_id=s.owner_id AND f.friend_id=u.id) AND"
                            + " EXISTS(SELECT 1 FROM friendship f WHERE f.user_id=u.id AND"
                            + " f.friend_id=s.owner_id) ORDER BY u.id",
                        Map.of("id", id),
                        (rs, n) -> {
                            var row = new LinkedHashMap<String, Object>();
                            row.put("id", rs.getString(1));
                            row.put("userId", rs.getString(1));
                            row.put("nickname", rs.getString(2));
                            row.put("avatarUrl", rs.getString(3));
                            row.put("role", "EDITOR");
                            return row;
                        });
        boolean editor =
                Boolean.TRUE.equals(out.get("isOwner"))
                        || collaborators.stream()
                                .anyMatch(c -> Long.toString(viewer).equals(c.get("userId")));
        out.put("collaborators", collaborators);
        out.put("canEditPosts", editor);
        var ids =
                jdbc.queryForList(
                        "SELECT post_id FROM story_post WHERE story_id=:id ORDER BY"
                            + " sort_order,post_id",
                        Map.of("id", id),
                        Long.class);
        var visible = posts.read(ids, viewer);
        out.put("posts", visible);
        out.put("postCount", visible.size());
        return out;
    }

    @Transactional
    public Map<String, Object> create(long viewer, JsonNode body) {
        Inputs.object(body);
        var collaborators = Inputs.ids(body, "collaboratorIds", 50);
        lockFriends(viewer, collaborators);
        String title = Inputs.text(body, "title", 100, true),
                description = Inputs.text(body, "description", 500, false),
                visibility = Inputs.visibility(body);
        policy.check(title);
        if (description != null) policy.check(description);
        String cover = cover(body, viewer, visibility);
        var ids = Inputs.ids(body, "postIds", 200);
        requirePosts(ids, viewer);
        var p =
                new MapSqlParameterSource("owner", viewer)
                        .addValue("title", title)
                        .addValue("description", description)
                        .addValue("visibility", visibility)
                        .addValue("cover", cover);
        var key = new GeneratedKeyHolder();
        jdbc.update(
                "INSERT INTO story_collection(owner_id,title,description,visibility,cover_url)"
                    + " VALUES(:owner,:title,:description,:visibility,:cover)",
                p,
                key,
                new String[] {"id"});
        long id = Objects.requireNonNull(key.getKey()).longValue();
        replacePosts(id, viewer, ids);
        for (long user : collaborators) insertCollaborator(id, user);
        return detail(id, viewer);
    }

    @Transactional
    public Map<String, Object> update(long id, long viewer, JsonNode body) {
        Inputs.object(body);
        var collaborators = Inputs.ids(body, "collaboratorIds", 50);
        if (body.has("collaboratorIds")) lockFriends(viewer, collaborators);
        lock(id, viewer, true);
        if (body.has("visibility")
                && !Inputs.visibility(body).equals("PUBLIC")
                && !body.has("coverUrl")) {
            String existingCover =
                    jdbc.queryForObject(
                            "SELECT cover_url FROM story_collection WHERE id=:id",
                            Map.of("id", id),
                            String.class);
            if (existingCover != null)
                assets.authorizeReference(existingCover, viewer, "IMAGE", true, null);
        }
        // Omitted fields are preserved; explicit null clears optional values.
        var changes = new ArrayList<String>();
        var p = new MapSqlParameterSource("id", id);
        for (String field : List.of("title", "description", "visibility", "coverUrl"))
            if (body.has(field)) {
                String value =
                        switch (field) {
                            case "title" -> Inputs.text(body, field, 100, true);
                            case "description" -> Inputs.text(body, field, 500, false);
                            case "visibility" -> Inputs.visibility(body);
                            default ->
                                    cover(
                                            body,
                                            viewer,
                                            body.has("visibility")
                                                    ? Inputs.visibility(body)
                                                    : jdbc.queryForObject(
                                                            "SELECT visibility FROM"
                                                                + " story_collection WHERE id=:id",
                                                            Map.of("id", id),
                                                            String.class));
                        };
                if ((field.equals("title") || field.equals("description")) && value != null)
                    policy.check(value);
                String column = field.equals("coverUrl") ? "cover_url" : field;
                changes.add(column + "=:" + field);
                p.addValue(field, value);
            }
        if (!changes.isEmpty())
            jdbc.update(
                    "UPDATE story_collection SET "
                            + String.join(",", changes)
                            + ",updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                    p);
        if (body.has("postIds")) {
            var ids = Inputs.ids(body, "postIds", 200);
            requirePosts(ids, viewer);
            replacePosts(id, viewer, ids);
        }
        if (body.has("collaboratorIds")) {
            jdbc.update("DELETE FROM story_collaborator WHERE story_id=:id", Map.of("id", id));
            for (long user : collaborators) insertCollaborator(id, user);
        }
        return detail(id, viewer);
    }

    @Transactional
    public void delete(long id, long viewer) {
        lock(id, viewer, true);
        jdbc.update(
                "UPDATE story_collection SET status='DELETED',updated_at=CURRENT_TIMESTAMP WHERE"
                    + " id=:id",
                Map.of("id", id));
    }

    @Transactional
    public Map<String, Object> collaborator(long id, long viewer, long user, boolean add) {
        if (add) lockFriends(viewer, List.of(user));
        lock(id, viewer, true);
        if (add) {
            int count =
                    jdbc.queryForObject(
                            "SELECT COUNT(*) FROM story_collaborator WHERE story_id=:id",
                            Map.of("id", id),
                            Integer.class);
            if (count >= 50) throw ApiException.invalid("最多 50 位协作者");
            if (jdbc.queryForList(
                            "SELECT user_id FROM story_collaborator WHERE story_id=:id AND"
                                + " user_id=:u",
                            Map.of("id", id, "u", user),
                            Long.class)
                    .isEmpty()) insertCollaborator(id, user);
        } else
            jdbc.update(
                    "DELETE FROM story_collaborator WHERE story_id=:id AND user_id=:u",
                    Map.of("id", id, "u", user));
        return detail(id, viewer);
    }

    @Transactional
    public Map<String, Object> post(long id, long viewer, long post, Integer order, boolean add) {
        lock(id, viewer, false);
        var ids =
                new ArrayList<>(
                        jdbc.queryForList(
                                "SELECT post_id FROM story_post WHERE story_id=:id ORDER BY"
                                    + " sort_order,post_id",
                                Map.of("id", id),
                                Long.class));
        if (add) {
            requirePosts(List.of(post), viewer);
            ids.remove(post);
            if (ids.size() >= 200) throw ApiException.invalid("最多 200 条印记");
            ids.add(order == null ? ids.size() : Math.min(order, ids.size()), post);
        } else ids.remove(post);
        // Preserve original attribution on reorder and remove only the requested membership.
        if (!add)
            jdbc.update(
                    "DELETE FROM story_post WHERE story_id=:id AND post_id=:p",
                    Map.of("id", id, "p", post));
        else if (jdbc.queryForList(
                        "SELECT post_id FROM story_post WHERE story_id=:id AND post_id=:p",
                        Map.of("id", id, "p", post),
                        Long.class)
                .isEmpty())
            jdbc.update(
                    "INSERT INTO story_post(story_id,post_id,added_by,sort_order)"
                        + " VALUES(:id,:p,:u,0)",
                    Map.of("id", id, "p", post, "u", viewer));
        for (int i = 0; i < ids.size(); i++)
            jdbc.update(
                    "UPDATE story_post SET sort_order=:n WHERE story_id=:id AND post_id=:p",
                    Map.of("id", id, "p", ids.get(i), "n", i));
        jdbc.update(
                "UPDATE story_collection SET updated_at=CURRENT_TIMESTAMP WHERE id=:id",
                Map.of("id", id));
        return detail(id, viewer);
    }

    private void lock(long id, long viewer, boolean ownerOnly) {
        var owners =
                jdbc.queryForList(
                        "SELECT owner_id FROM story_collection WHERE id=:id AND status='ACTIVE'",
                        Map.of("id", id),
                        Long.class);
        if (owners.isEmpty()) throw Inputs.missing();
        long owner = owners.get(0);
        locks.lockPair(owner, viewer);
        boolean friend =
                owner != viewer
                        && relationships.friendsLocked(owner, List.of(viewer)).contains(viewer);
        var active =
                jdbc.queryForList(
                        "SELECT owner_id FROM story_collection WHERE id=:id AND status='ACTIVE' FOR"
                            + " UPDATE",
                        Map.of("id", id),
                        Long.class);
        if (active.isEmpty()) throw Inputs.missing();
        if (owner == viewer) return;
        if (!ownerOnly
                && friend
                && !jdbc.queryForList(
                                "SELECT user_id FROM story_collaborator WHERE story_id=:id AND"
                                    + " user_id=:u FOR UPDATE",
                                Map.of("id", id, "u", viewer),
                                Long.class)
                        .isEmpty()) return;
        throw new ApiException(403, 40301, "无权修改此故事集");
    }

    private void lockFriends(long owner, List<Long> users) {
        var all = new ArrayList<>(users);
        all.add(owner);
        locks.lockUsers(all);
        if (!relationships.friendsLocked(owner, users).containsAll(users))
            throw new ApiException(403, 40301, "只能邀请当前好友协作");
    }

    private String cover(JsonNode body, long viewer, String visibility) {
        String url = Inputs.text(body, "coverUrl", 2000, false);
        return url == null ? null : assets.authorizeReference(url, viewer, "IMAGE", true, null);
    }

    private void requirePosts(List<Long> ids, long viewer) {
        if (posts.read(ids, viewer).size() != ids.size()) throw Inputs.missing();
    }

    private void insertCollaborator(long id, long user) {
        jdbc.update(
                "INSERT INTO story_collaborator(story_id,user_id) VALUES(:id,:u)",
                Map.of("id", id, "u", user));
    }

    private void replacePosts(long id, long viewer, List<Long> ids) {
        jdbc.update("DELETE FROM story_post WHERE story_id=:id", Map.of("id", id));
        for (int i = 0; i < ids.size(); i++)
            jdbc.update(
                    "INSERT INTO story_post(story_id,post_id,added_by,sort_order)"
                        + " VALUES(:id,:p,:u,:n)",
                    Map.of("id", id, "p", ids.get(i), "u", viewer, "n", i));
    }
}
