package com.momentsync.media;

import com.momentsync.memory.StoryVisibility;
import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

@Service
public class MediaAssets {
    private final NamedParameterJdbcTemplate jdbc;
    private final ImageStorage images;
    private final Clock clock;
    private final String base;
    private final byte[] secret;
    private final long ttl;

    public MediaAssets(
            NamedParameterJdbcTemplate jdbc,
            ImageStorage images,
            Clock clock,
            @Value("${moment.media.public-base-url:http://localhost:8080}") String base,
            @Value("${moment.auth.secret}") String secret,
            @Value("${moment.media.ticket-seconds:600}") long ttl) {
        this.jdbc = jdbc;
        this.images = images;
        this.clock = clock;
        this.base = base.replaceAll("/+$", "");
        this.secret = ("moment-media-v1:" + secret).getBytes(StandardCharsets.UTF_8);
        this.ttl = ttl;
        if (ttl < 30 || ttl > 3600) throw new IllegalArgumentException("媒体票据有效期须为 30–3600 秒");
    }

    public record Asset(String key, long owner, String type, String url, String purpose) {}

    @Transactional
    public String register(String url, long owner, String type, boolean protectedPreview) {
        String key = URI.create(url).getPath().replaceAll(".*/", "");
        jdbc.update(
                "INSERT INTO media_asset(asset_key,owner_id,media_type,source_url,purpose)"
                        + " VALUES(:k,:o,:t,:u,:p)",
                Map.of(
                        "k",
                        key,
                        "o",
                        owner,
                        "t",
                        type,
                        "u",
                        url,
                        "p",
                        protectedPreview ? "POST" : "GENERAL"));
        return protectedPreview ? readUrl(url, owner, "U", 0) : url;
    }

    public Optional<Asset> find(String key) {
        var registered =
                jdbc
                        .query(
                                "SELECT * FROM media_asset WHERE asset_key=:k",
                                Map.of("k", key),
                                (rs, n) ->
                                        new Asset(
                                                rs.getString("asset_key"),
                                                rs.getLong("owner_id"),
                                                rs.getString("media_type"),
                                                rs.getString("source_url"),
                                                rs.getString("purpose")))
                        .stream()
                        .findFirst();
        if (registered.isPresent() || !LocalImageReference.validName(key)) return registered;
        // Week 1 local files are resolved from their existing records, without claiming ownership
        // by URL.
        return jdbc
                .query(
                        "SELECT p.user_id,m.media_url FROM post_media m JOIN post p ON"
                                + " p.id=m.post_id WHERE m.media_type='IMAGE' AND m.media_url LIKE"
                                + " :suffix ORDER BY p.id,m.id",
                        Map.of("suffix", "%/api/files/images/" + key),
                        (rs, n) ->
                                new Asset(key, rs.getLong(1), "IMAGE", rs.getString(2), "LEGACY"))
                .stream()
                .filter(a -> key.equals(images.localFileName(a.url())))
                .findFirst();
    }

    private String key(String url) {
        if (url == null || url.isBlank()) return null;
        try {
            URI u = URI.create(url);
            String path = u.normalize().getPath();
            if (path == null) return null;
            String candidate = path.replaceAll(".*/", "");
            if (!candidate.matches(
                    "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.(jpg|png|mp4)"))
                return null;
            if (!path.endsWith("/api/files/assets/" + candidate)
                    && !path.endsWith("/api/files/images/" + candidate)) return null;
            URI origin = URI.create(base);
            if (u.getRawAuthority() != null
                    && (!Objects.equals(u.getScheme(), origin.getScheme())
                            || !Objects.equals(u.getRawAuthority(), origin.getRawAuthority())))
                throw ApiException.invalid("媒体地址不属于本站");
            return candidate;
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("媒体地址格式无效");
        }
    }

    /**
     * Postcard canvases remain GENERAL uploads until the separate private-image contract is
     * settled. Never turn a protected post/capsule asset into a public canvas reference.
     */
    @Transactional
    public String authorizePostcardImage(String url, long user) {
        String k = key(url);
        if (k == null) throw ApiException.invalid("明信片须使用本站上传的图片");
        var rows =
                jdbc.query(
                        "SELECT * FROM media_asset WHERE asset_key=:k FOR UPDATE",
                        Map.of("k", k),
                        (rs, n) ->
                                new Asset(
                                        rs.getString("asset_key"),
                                        rs.getLong("owner_id"),
                                        rs.getString("media_type"),
                                        rs.getString("source_url"),
                                        rs.getString("purpose")));
        if (rows.isEmpty()) throw ApiException.invalid("图片未登记，请重新上传");
        var asset = rows.get(0);
        if (asset.owner() != user || !asset.type().equals("IMAGE"))
            throw new ApiException(403, 40301, "无权引用此图片");
        var p = Map.of("url", asset.url());
        if (!asset.purpose().equals("GENERAL")
                || !jdbc.queryForList(
                                "SELECT id FROM post_media WHERE media_url=:url FOR UPDATE",
                                p,
                                Long.class)
                        .isEmpty()
                || !jdbc.queryForList(
                                "SELECT id FROM story_collection WHERE cover_url=:url FOR UPDATE",
                                p,
                                Long.class)
                        .isEmpty()) throw ApiException.invalid("明信片须重新上传合成图，不能复用印记或故事集图片");
        if (asset.url().length() > 255) throw ApiException.invalid("明信片图片地址过长");
        images.find(k);
        return asset.url();
    }

    private static final java.util.regex.Pattern CLOUD_VIDEO_URL =
            java.util.regex.Pattern.compile(
                    "^cloud://[A-Za-z0-9._-]+/videos/[A-Za-z0-9/_.-]{1,260}\\.(?:mp4|mov|m4v)$",
                    java.util.regex.Pattern.CASE_INSENSITIVE);

    private static boolean isCloudVideoUrl(String url) {
        return url != null && !url.contains("..") && CLOUD_VIDEO_URL.matcher(url).matches();
    }

    @Transactional
    public String authorizeReference(
            String url, long user, String type, boolean restricted, Long editingPost) {
        String k = key(url);
        if (k == null) {
            if ("VIDEO".equals(type) && isCloudVideoUrl(url)) {
                return url;
            }
            if (restricted || !"IMAGE".equals(type)) throw ApiException.invalid("受限内容须使用本站上传的媒体");
            return url; // Existing public image references retain the Week 1 contract.
        }
        var asset = find(k).orElse(null);
        if (asset == null || asset.purpose().equals("LEGACY")) {
            // Legacy local images may only be preserved on their existing record, never claimed by
            // URL.
            String legacyUrl = asset == null ? url : asset.url();
            if (editingPost != null
                    && type.equals("IMAGE")
                    && images.localFileName(legacyUrl) != null
                    && count(
                                    "SELECT COUNT(*) FROM post_media WHERE post_id=:id AND"
                                            + " media_url=:url",
                                    Map.of("id", editingPost, "url", legacyUrl))
                            > 0) return legacyUrl;
            throw ApiException.invalid("媒体未登记或不属于当前用户，请重新上传");
        }
        if (asset.owner() != user || !asset.type().equals(type))
            throw new ApiException(403, 40301, "无权引用此媒体");
        jdbc.queryForList(
                "SELECT asset_key FROM media_asset WHERE asset_key=:k FOR UPDATE",
                Map.of("k", k),
                String.class);
        if (!jdbc.queryForList(
                        "SELECT p.id FROM post p JOIN post_media m ON m.post_id=p.id WHERE"
                            + " m.media_url=:url AND p.status='PUBLISHED' AND p.unlock_at>:now FOR"
                            + " UPDATE",
                        Map.of("url", asset.url(), "now", LocalDateTime.now(clock)),
                        Long.class)
                .isEmpty()) throw new ApiException(403, 40303, "未开启胶囊的媒体不能用于其他内容");
        if (!jdbc.queryForList(
                        "SELECT id FROM scenery_postcard WHERE image_url=:url FOR UPDATE",
                        Map.of("url", asset.url()),
                        Long.class)
                .isEmpty()) throw ApiException.invalid("明信片图片不能复用于印记或故事集，请重新上传");
        jdbc.update("UPDATE media_asset SET purpose='POST' WHERE asset_key=:k", Map.of("k", k));
        return asset.url();
    }

    public void requireCapsuleExclusive(String source, Long editingPost) {
        var params = Map.of("url", source, "id", editingPost == null ? 0L : editingPost);
        if (!jdbc.queryForList(
                                "SELECT post_id FROM post_media WHERE media_url=:url AND"
                                        + " post_id<>:id FOR UPDATE",
                                params,
                                Long.class)
                        .isEmpty()
                || !jdbc.queryForList(
                                "SELECT id FROM story_collection WHERE cover_url=:url FOR UPDATE",
                                params,
                                Long.class)
                        .isEmpty()) throw ApiException.invalid("胶囊须使用未被其他内容引用的新上传媒体");
    }

    @FunctionalInterface
    public interface TicketIssuer {
        String url(String source, String context, long id);
    }

    public TicketIssuer issuer(long viewer) {
        long version = version(viewer);
        return (source, context, id) -> signUrl(source, viewer, version, context, id);
    }

    public String readUrl(String source, long viewer, String context, long id) {
        if (key(source) == null) return source;
        return signUrl(source, viewer, version(viewer), context, id);
    }

    private String signUrl(String source, long viewer, long version, String context, long id) {
        String k = key(source);
        if (k == null) return source;
        String payload =
                k
                        + ":"
                        + viewer
                        + ":"
                        + version
                        + ":"
                        + context
                        + ":"
                        + id
                        + ":"
                        + (clock.instant().getEpochSecond() + ttl);
        String encoded =
                Base64.getUrlEncoder()
                        .withoutPadding()
                        .encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return base + "/api/files/assets/" + k + "?ticket=" + encoded + "." + signature(encoded);
    }

    public Asset verify(String k, String ticket) {
        try {
            if (ticket == null || ticket.length() > 1500) throw missing();
            String[] parts = ticket.split("\\.", -1);
            if (parts.length != 2
                    || !MessageDigest.isEqual(
                            signature(parts[0]).getBytes(StandardCharsets.US_ASCII),
                            parts[1].getBytes(StandardCharsets.US_ASCII))) throw missing();
            String[] values =
                    new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8)
                            .split(":", -1);
            if (values.length != 6 || !values[0].equals(k)) throw missing();
            long viewer = Long.parseLong(values[1]),
                    v = Long.parseLong(values[2]),
                    id = Long.parseLong(values[4]),
                    expires = Long.parseLong(values[5]);
            if (expires <= clock.instant().getEpochSecond() || version(viewer) != v)
                throw missing();
            Asset asset = find(k).orElseThrow(MediaAssets::missing);
            var p = new HashMap<String, Object>();
            p.put("viewer", viewer);
            p.put("id", id);
            p.put("url", asset.url());
            p.put("now", LocalDateTime.now(clock));
            p.put("commentImage", "%\"" + asset.url() + "\"%");
            boolean allowed =
                    switch (values[3]) {
                        case "P" ->
                                count(
                                                "SELECT COUNT(*) FROM post p JOIN post_media m ON"
                                                        + " m.post_id=p.id WHERE p.id=:id AND"
                                                        + " m.media_url=:url AND "
                                                        + PostVisibility.FOR_VIEWER,
                                                p)
                                        > 0;
                        case "S" ->
                                count(
                                                "SELECT COUNT(*) FROM story_collection s WHERE"
                                                        + " s.id=:id AND s.cover_url=:url AND "
                                                        + StoryVisibility.READABLE,
                                                p)
                                        > 0;
                        case "C" -> count("SELECT COUNT(*) FROM comment c JOIN post p ON p.id=c.post_id"
                                + " WHERE c.id=:id AND c.status='PUBLISHED' AND c.image_urls LIKE :commentImage AND "
                                + PostVisibility.FOR_VIEWER,p) > 0;
                        case "R" -> count("SELECT COUNT(*) FROM comment c JOIN post p ON p.id=c.post_id"
                                + " JOIN `user` reviewer ON reviewer.id=:viewer"
                                + " WHERE c.id=:id AND c.status='PUBLISHED' AND c.image_urls LIKE :commentImage"
                                + " AND p.status IN ('PUBLISHED','OFFLINE')"
                                + " AND reviewer.status='ACTIVE' AND reviewer.role='ADMIN'", p) > 0;
                        case "U" -> asset.owner() == viewer && previewReadable(asset, p);
                        default -> false;
                    };
            if (!allowed) throw missing();
            return asset;
        } catch (IllegalArgumentException e) {
            throw missing();
        }
    }

    private boolean previewReadable(Asset a, Map<String, Object> p) {
        long associations =
                count("SELECT COUNT(*) FROM post_media WHERE media_url=:url", p)
                        + count("SELECT COUNT(*) FROM story_collection WHERE cover_url=:url", p);
        return associations == 0
                || count(
                                "SELECT COUNT(*) FROM post p JOIN post_media m ON m.post_id=p.id"
                                        + " WHERE m.media_url=:url AND "
                                        + PostVisibility.FOR_VIEWER,
                                p)
                        > 0
                || count(
                                "SELECT COUNT(*) FROM story_collection s WHERE s.cover_url=:url AND"
                                        + " "
                                        + StoryVisibility.READABLE,
                                p)
                        > 0;
    }

    public boolean anonymousAllowed(String key) {
        var a = find(key);
        if (a.isEmpty()) return true;
        var p = Map.<String, Object>of("url", a.get().url(), "now", LocalDateTime.now(clock));
        if (count(
                        "SELECT COUNT(*) FROM post p JOIN post_media m ON m.post_id=p.id WHERE"
                                + " m.media_url=:url AND "
                                + PostVisibility.PUBLIC,
                        p)
                > 0) return true;
        if (count(
                        "SELECT COUNT(*) FROM story_collection s JOIN `user` u ON u.id=s.owner_id"
                                + " WHERE s.cover_url=:url AND s.status='ACTIVE' AND"
                                + " s.visibility='PUBLIC' AND u.status='ACTIVE'",
                        p)
                > 0) return true;
        return a.get().purpose().equals("GENERAL")
                && count("SELECT COUNT(*) FROM post_media WHERE media_url=:url", p) == 0
                && count("SELECT COUNT(*) FROM story_collection WHERE cover_url=:url", p) == 0;
    }

    private long version(long user) {
        var versions =
                jdbc.queryForList(
                        "SELECT credential_version FROM `user` WHERE id=:u AND status='ACTIVE' AND"
                                + " role IN ('USER','ADMIN')",
                        Map.of("u", user),
                        Long.class);
        if (versions.isEmpty()) throw missing();
        return versions.get(0);
    }

    private long count(String sql, Map<String, ?> p) {
        return jdbc.queryForObject(sql, p, Long.class);
    }

    private String signature(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ApiException missing() {
        return new ApiException(404, 40401, "媒体不存在或已不可见");
    }
}
