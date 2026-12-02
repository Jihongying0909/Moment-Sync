package com.momentsync.media;

import com.momentsync.web.ApiException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Set;
import java.util.UUID;

@Service
public class VideoStorage {
    private final Path directory;
    private final long maxBytes;
    private final String base;

    public VideoStorage(
            @Value("${moment.media.directory:./uploads}") String dir,
            @Value("${moment.media.video-max-bytes:52428800}") long maxBytes,
            @Value("${moment.media.public-base-url:http://localhost:8080}") String base) {
        this.directory = Path.of(dir).toAbsolutePath().normalize();
        this.maxBytes = maxBytes;
        this.base = base.replaceAll("/+$", "");
    }

    public String save(MultipartFile file) throws IOException {
        if (file.isEmpty()) throw ApiException.invalid("请选择 MP4 视频");
        if (file.getSize() > maxBytes) throw new ApiException(413, 41301, "视频超过大小限制");
        if (!"video/mp4".equalsIgnoreCase(file.getContentType())
                || file.getOriginalFilename() == null
                || !file.getOriginalFilename().toLowerCase(java.util.Locale.ROOT).endsWith(".mp4"))
            throw ApiException.invalid("仅支持 MP4 视频");
        Files.createDirectories(directory);
        Path target = directory.resolve(UUID.randomUUID() + ".mp4");
        try {
            file.transferTo(target);
            if (Files.size(target) > maxBytes) throw new ApiException(413, 41301, "视频超过大小限制");
            validate(target);
        } catch (IOException | RuntimeException e) {
            Files.deleteIfExists(target);
            throw e;
        }
        return base + "/api/files/assets/" + target.getFileName();
    }

    private void validate(Path file) throws IOException {
        // Traverse ISO BMFF top-level boxes; MIME or an isolated ftyp signature is insufficient.
        try (var in = new RandomAccessFile(file.toFile(), "r")) {
            boolean ftyp = false, moov = false, mdat = false;
            int boxes = 0;
            while (in.getFilePointer() < in.length()) {
                long start = in.getFilePointer();
                if (in.length() - start < 8 || ++boxes > 10000)
                    throw ApiException.invalid("MP4 容器损坏");
                long size = Integer.toUnsignedLong(in.readInt());
                byte[] type = new byte[4];
                in.readFully(type);
                String kind = new String(type, StandardCharsets.US_ASCII);
                int header = 8;
                if (size == 1) {
                    size = in.readLong();
                    header = 16;
                }
                if (size == 0) size = in.length() - start;
                if (size < header || size > in.length() - start)
                    throw ApiException.invalid("MP4 容器损坏");
                if (kind.equals("ftyp")) {
                    if (start != 0 || size < header + 8) throw ApiException.invalid("MP4 类型无效");
                    byte[] brand = new byte[4];
                    in.readFully(brand);
                    ftyp =
                            Set.of(
                                            "isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42",
                                            "avc1", "M4V ", "MSNV", "dash")
                                    .contains(new String(brand, StandardCharsets.US_ASCII));
                }
                if (kind.equals("moov")) moov = size > header;
                if (kind.equals("mdat")) mdat = size > header;
                in.seek(start + size);
            }
            if (!ftyp || !moov || !mdat) throw ApiException.invalid("缺少有效的 MP4 视频容器数据");
        }
    }

    public Path find(String key) {
        if (!key.matches("[a-f0-9-]{36}\\.mp4")) throw new ApiException(404, 40401, "媒体不存在");
        Path p = directory.resolve(key);
        if (!Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS))
            throw new ApiException(404, 40401, "媒体不存在");
        return p;
    }
}
