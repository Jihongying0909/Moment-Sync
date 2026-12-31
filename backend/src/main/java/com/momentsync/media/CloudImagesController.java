package com.momentsync.media;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(name="moment.cloud.images", havingValue="true")
@RequestMapping("/api/cloud-images")
public class CloudImagesController {
    private static final int PART = 480 * 1024;
    private static final int BATCH_MAX_ITEMS = 16;
    private static final int BATCH_MAX_BYTES = 580 * 1024;
    private static final Pattern SCENERY_NAME = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9_-]{0,80}\\.(?:webp|jpg|jpeg|png)$", Pattern.CASE_INSENSITIVE);
    private final ImageStorage storage;
    private final PublicImages visible;
    private final CurrentUserProvider users;
    private final MediaAssets assets;
    private final Path sceneryRoot;
    private final Path sceneryMiniRoot;

    CloudImagesController(ImageStorage storage, PublicImages visible, CurrentUserProvider users, MediaAssets assets) {
        this(storage, visible, users, assets, "./uploads");
    }

    @Autowired
    CloudImagesController(
            ImageStorage storage,
            PublicImages visible,
            CurrentUserProvider users,
            MediaAssets assets,
            @Value("${moment.media.directory:./uploads}") String mediaDirectory) {
        this.storage = storage;
        this.visible = visible;
        this.users = users;
        this.assets = assets;
        Path base = Path.of(mediaDirectory).toAbsolutePath().normalize();
        this.sceneryRoot = base.resolve("scenery");
        this.sceneryMiniRoot = base.resolve("scenery-mini");
    }

    public record Upload(String base64, String purpose) {}
    public record Chunk(String base64, boolean more) {}
    public record SceneryChunk(String base64, boolean more, String ext) {}
    public record SceneryBatchRequest(List<String> names) {}
    public record SceneryItem(String base64, String ext) {}
    public record SceneryBatchResponse(Map<String, SceneryItem> items, List<String> remaining) {}

    // One instance for this coursework environment. Bound the number, size and lifetime of partial uploads.
    private record Key(long owner, String uploadId) {}
    public record Segment(String uploadId, int index, int count, String purpose, String data) {}
    private static class Buffer {
        final int count;
        final String purpose;

        Buffer(Segment first) {
            count = first.count();
            purpose = first.purpose();
        }

        final long created = System.nanoTime();
        final StringBuilder text = new StringBuilder();
        int next;
    }
    private final java.util.Map<Key,Buffer> pending = new java.util.HashMap<>();

    @PostMapping("/segment")
    @Transactional(rollbackFor = Exception.class)
    public ApiResponse<ImageController.UploadedImage> segment(@RequestBody Segment part) throws IOException {
        Key key = new Key(users.requireUserId(), part.uploadId());
        if (part.uploadId() == null || !part.uploadId().matches("[0-9a-z-]{8,64}") ||
                part.count() < 1 || part.count() > 48 || part.index() < 0 || part.index() >= part.count() ||
                part.data() == null || part.data().isEmpty() || part.data().length() > 90 * 1024)
            throw ApiException.invalid("图片分片无效");
        String complete;
        synchronized (pending) {
            pending.values().removeIf(b -> System.nanoTime() - b.created > 180_000_000_000L);
            if (part.index() == 0) {
                if (pending.size() >= 16) throw ApiException.invalid("上传繁忙，请稍后重试");
                pending.put(key, new Buffer(part));
            }
            Buffer b = pending.get(key);
            if (b == null || b.next != part.index() || b.count != part.count()
                    || !java.util.Objects.equals(b.purpose, part.purpose())) {
                throw ApiException.invalid("上传中断，请重试");
            }
            b.text.append(part.data());
            if (++b.next < part.count()) return ApiResponse.success(null);
            pending.remove(key);
            complete = b.text.toString();
        }
        return upload(new Upload(complete, part.purpose()));
    }

    @PostMapping
    @Transactional(rollbackFor = Exception.class)
    public ApiResponse<ImageController.UploadedImage> upload(@RequestBody Upload image) throws IOException {
        long owner = users.requireUserId();
        if (image.base64() == null || image.base64().length() > 4 * 1024 * 1024)
            throw ApiException.invalid("请将图片压缩至 3 MB 内");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(image.base64());
        } catch (IllegalArgumentException e) {
            throw ApiException.invalid("图片编码无效");
        }
        String url = storage.saveStream(new ByteArrayInputStream(bytes));
        String ref = assets.register(url, owner, "IMAGE", "POST".equals(image.purpose()));
        return ApiResponse.success(new ImageController.UploadedImage(ref));
    }

    ApiResponse<Chunk> read(String kind, String name, String ticket, int part) throws IOException {
        return read(kind, name, ticket, part, false);
    }

    @GetMapping("/{kind}/{name}")
    public ApiResponse<Chunk> read(@PathVariable String kind, @PathVariable String name,
            @RequestParam(required=false) String ticket, @RequestParam(defaultValue="0") int part,
            @RequestParam(defaultValue="false") boolean preview) throws IOException {
        users.requireUserId();
        if (!LocalImageReference.validName(name) || part < 0 || part > ImageStorage.MAX_BYTES / PART)
            throw ApiException.invalid("无效的图片请求");
        java.nio.file.Path file;
        if ("images".equals(kind)) file = visible.requireReadable(name);
        else if ("assets".equals(kind) && "IMAGE".equals(assets.verify(name, ticket).type())) file = storage.find(name);
        else throw ApiException.invalid("无效的图片类型");
        if (preview && part == 0) {
            var thumb = FeedPreview.jpeg(file);
            if (thumb != null) return ApiResponse.success(new Chunk(Base64.getEncoder().encodeToString(thumb), false));
        }
        long start = (long) part * PART;
        long size = Files.size(file);
        if (start >= size) throw ApiException.invalid("图片分段不存在");
        try (var stream = Files.newInputStream(file)) {
            stream.skipNBytes(start);
            byte[] data = stream.readNBytes(PART);
            return ApiResponse.success(new Chunk(Base64.getEncoder().encodeToString(data), start + data.length < size));
        }
    }

    @GetMapping("/scenery/{name}")
    public ApiResponse<SceneryChunk> readScenery(
            @PathVariable String name,
            @RequestParam(defaultValue = "0") int part,
            @RequestParam(defaultValue = "false") boolean hd) throws IOException {
        if (part < 0 || part > ImageStorage.MAX_BYTES / PART) {
            throw ApiException.invalid("无效的图片请求");
        }
        ResolvedScenery resolved = resolveSceneryFile(name, hd);
        long start = (long) part * PART;
        long size = Files.size(resolved.file());
        if (start >= size) {
            throw ApiException.invalid("图片分段不存在");
        }
        try (var stream = Files.newInputStream(resolved.file())) {
            stream.skipNBytes(start);
            byte[] data = stream.readNBytes(PART);
            return ApiResponse.success(new SceneryChunk(
                    Base64.getEncoder().encodeToString(data),
                    start + data.length < size,
                    resolved.ext()));
        }
    }

    @PostMapping("/scenery-batch")
    public ApiResponse<SceneryBatchResponse> readSceneryBatch(@RequestBody SceneryBatchRequest body) throws IOException {
        if (body == null || body.names() == null || body.names().isEmpty()) {
            return ApiResponse.success(new SceneryBatchResponse(Map.of(), List.of()));
        }
        LinkedHashSet<String> unique = new LinkedHashSet<>();
        for (String raw : body.names()) {
            if (raw == null) continue;
            String trimmed = raw.trim();
            if (!trimmed.isEmpty()) {
                unique.add(trimmed);
                if (unique.size() >= BATCH_MAX_ITEMS) break;
            }
        }
        Map<String, SceneryItem> items = new LinkedHashMap<>();
        List<String> remaining = new ArrayList<>();
        int totalBytes = 0;
        for (String name : unique) {
            ResolvedScenery resolved;
            try {
                resolved = resolveSceneryFile(name);
            } catch (ApiException ignored) {
                continue;
            }
            long size = Files.size(resolved.file());
            if (size <= 0 || size > PART) {
                remaining.add(name);
                continue;
            }
            if (!items.isEmpty() && totalBytes + size > BATCH_MAX_BYTES) {
                remaining.add(name);
                continue;
            }
            byte[] bytes = Files.readAllBytes(resolved.file());
            items.put(name, new SceneryItem(Base64.getEncoder().encodeToString(bytes), resolved.ext()));
            totalBytes += bytes.length;
        }
        return ApiResponse.success(new SceneryBatchResponse(items, remaining));
    }

    private record ResolvedScenery(Path file, String ext) {}

    private ResolvedScenery resolveSceneryFile(String name) {
        return resolveSceneryFile(name, false);
    }

    private ResolvedScenery resolveSceneryFile(String name, boolean hd) {
        if (name == null || !SCENERY_NAME.matcher(name).matches()) {
            throw ApiException.invalid("无效的风物图片名");
        }
        int dot = name.lastIndexOf('.');
        String stem = name.substring(0, dot);
        String origExt = name.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (hd) {
            Path origFirst = safeRegularFile(sceneryRoot, name);
            if (origFirst != null) {
                return new ResolvedScenery(origFirst, "jpeg".equals(origExt) ? "jpg" : origExt);
            }
        }
        Path mini = safeRegularFile(sceneryMiniRoot, stem + ".jpg");
        if (mini != null) {
            return new ResolvedScenery(mini, "jpg");
        }
        Path orig = safeRegularFile(sceneryRoot, name);
        if (orig != null) {
            return new ResolvedScenery(orig, "jpeg".equals(origExt) ? "jpg" : origExt);
        }
        throw new ApiException(404, 40401, "风物图片不存在");
    }

    private static Path safeRegularFile(Path dir, String filename) {
        Path candidate = dir.resolve(filename).normalize();
        if (!candidate.startsWith(dir)) return null;
        if (!Files.isRegularFile(candidate, LinkOption.NOFOLLOW_LINKS)) return null;
        try {
            Path realDir = dir.toRealPath();
            Path realFile = candidate.toRealPath();
            if (!realFile.startsWith(realDir)) return null;
            return realFile;
        } catch (IOException ex) {
            return null;
        }
    }
}
