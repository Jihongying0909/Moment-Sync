package com.momentsync.scenery;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;

import com.momentsync.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SceneryAssetController {
    private static final Map<String, MediaType> TYPES = Map.of(
            "webp", MediaType.parseMediaType("image/webp"),
            "jpg", MediaType.IMAGE_JPEG,
            "jpeg", MediaType.IMAGE_JPEG,
            "png", MediaType.IMAGE_PNG);
    private static final String CACHE_CONTROL = "public, max-age=604800";

    private final Path root;

    SceneryAssetController(@Value("${moment.media.directory:./uploads}") String directory) {
        this.root = Path.of(directory).toAbsolutePath().normalize().resolve("scenery");
    }

    @GetMapping("/uploads/scenery/{*path}")
    public ResponseEntity<Resource> asset(@PathVariable("path") String path) {
        String relative = path.startsWith("/") ? path.substring(1) : path;
        if (relative.isBlank()) throw missing();

        Path candidate = root.resolve(relative).normalize();
        if (!candidate.startsWith(root)) throw missing();

        Path realRoot;
        Path file;
        try {
            realRoot = root.toRealPath();
            file = candidate.toRealPath();
        } catch (IOException error) {
            throw missing();
        }
        if (!file.startsWith(realRoot) || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
            throw missing();
        }

        String name = file.getFileName().toString();
        int dot = name.lastIndexOf('.');
        if (dot < 0) throw missing();
        MediaType type = TYPES.get(name.substring(dot + 1).toLowerCase(Locale.ROOT));
        if (type == null) throw missing();

        return ResponseEntity.ok()
                .contentType(type)
                .header("Cache-Control", CACHE_CONTROL)
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(file));
    }

    private static ApiException missing() {
        return new ApiException(404, 40401, "风物资源不存在");
    }
}
