package com.momentsync.media;

import java.io.IOException;
import com.momentsync.auth.CurrentUserProvider;
import com.momentsync.web.ApiException;
import com.momentsync.web.ApiResponse;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartHttpServletRequest;

@RestController
@RequestMapping("/api/files/images")
public class ImageController {
    private final ImageStorage storage;
    private final CurrentUserProvider users;

    private final PostImageVisibility visibility;
    private final MediaAssets assets;

    ImageController(ImageStorage storage, CurrentUserProvider users, PostImageVisibility visibility, MediaAssets assets) {
        this.assets = assets;
        this.storage = storage;
        this.users = users;
        this.visibility = visibility;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<UploadedImage> upload(MultipartHttpServletRequest request) throws IOException {
        long owner = users.requireUserId();
        var files = request.getMultiFileMap();
        if (files.size() != 1 || !files.containsKey("file") || files.get("file").size() != 1) {
            throw ApiException.invalid("请通过 file 字段上传一张图片");
        }
        return ApiResponse.success(new UploadedImage(assets.register(storage.save(files.getFirst("file")), owner, "IMAGE", "POST".equals(request.getParameter("purpose")))));
    }

    // 微信 image 组件无法附带 Bearer 头；只有生成的图片地址允许匿名读取。
    @GetMapping("/{name}")
    public ResponseEntity<Resource> image(@PathVariable String name) {
        var file = storage.find(name);
        visibility.requireReadable(name);
        if (!assets.anonymousAllowed(name)) throw new ApiException(404, 40401, "图片不存在");
        return ResponseEntity.ok()
                .contentType(name.endsWith(".png") ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG)
                .header("Cache-Control", "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(file));
    }

    public record UploadedImage(String imageUrl) {}
}
