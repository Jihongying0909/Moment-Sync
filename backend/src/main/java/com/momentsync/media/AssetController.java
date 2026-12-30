package com.momentsync.media;

import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartHttpServletRequest;

import java.io.IOException;
import java.util.Map;

@RestController
public class AssetController {
    private final MediaAssets assets;
    private final VideoStorage videos;
    private final ImageStorage images;
    private final CurrentUserProvider users;

    public AssetController(
            MediaAssets assets,
            VideoStorage videos,
            ImageStorage images,
            CurrentUserProvider users) {
        this.assets = assets;
        this.videos = videos;
        this.images = images;
        this.users = users;
    }

    @PostMapping(value = "/api/files/videos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<Map<String, String>> upload(MultipartHttpServletRequest request)
            throws IOException {
        long user = users.requireUserId();
        var files = request.getMultiFileMap();
        if (files.size() != 1 || !files.containsKey("file") || files.get("file").size() != 1)
            throw ApiException.invalid("请通过 file 上传一个视频");
        String url = assets.register(videos.save(files.getFirst("file")), user, "VIDEO", true);
        return ApiResponse.success(Map.of("url", url, "videoUrl", url, "imageUrl", url));
    }

    @GetMapping("/api/files/assets/{key}")
    public ResponseEntity<Resource> read(
            @PathVariable String key, @RequestParam(required = false) String ticket,
            @RequestParam(defaultValue = "false") boolean preview) {
        var asset = assets.verify(key, ticket);
        var file = asset.type().equals("VIDEO") ? videos.find(key) : images.find(key);
        byte[] thumb = preview && "IMAGE".equals(asset.type()) ? FeedPreview.jpeg(file) : null;
        return ResponseEntity.ok()
                .contentType(
                        MediaType.parseMediaType(
                                asset.type().equals("VIDEO")
                                        ? "video/mp4"
                                        : key.endsWith("png") ? "image/png" : "image/jpeg"))
                .header("Cache-Control", "private, no-store")
                .header("X-Content-Type-Options", "nosniff")
                .header("Referrer-Policy", "no-referrer")
                .body(thumb == null ? new FileSystemResource(file) : new org.springframework.core.io.ByteArrayResource(thumb));
    }
}
