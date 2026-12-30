package com.momentsync.media;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Base64;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(name="moment.cloud.images", havingValue="true")
@RequestMapping("/api/cloud-images")
public class CloudImagesController {
    private static final int PART = 480 * 1024;
    private final ImageStorage storage;
    private final PublicImages visible;
    private final CurrentUserProvider users;
    private final MediaAssets assets;

    CloudImagesController(ImageStorage storage, PublicImages visible, CurrentUserProvider users, MediaAssets assets) {
        this.storage = storage;
        this.visible = visible;
        this.users = users;
        this.assets = assets;
    }

    public record Upload(String base64, String purpose) {}
    public record Chunk(String base64, boolean more) {}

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
}
