package com.momentsync.media;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Semaphore;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

/** Optional previews for verified, normalized JPEG files. Authorization stays with the caller. */
final class FeedPreview {
    private record Version(Path path, long length, long updated) {}
    private static final Map<Version, byte[]> CACHE = new LinkedHashMap<>(48, .75f, true);
    private static final Semaphore DECODERS = new Semaphore(2);

    private FeedPreview() {}

    static byte[] jpeg(Path file) {
        try {
            if (!file.getFileName().toString().endsWith(".jpg")) return null;
            long size = Files.size(file);
            if (size < 96 * 1024) return null;
            var key = new Version(file, size, Files.getLastModifiedTime(file).toMillis());
            synchronized (CACHE) {
                var hit = CACHE.get(key);
                if (hit != null) return hit;
            }
            if (!DECODERS.tryAcquire()) return null;
            try {
                byte[] bytes = resize(file);
                if (bytes == null || bytes.length >= size || bytes.length > 256 * 1024) return null;
                synchronized (CACHE) {
                    CACHE.put(key, bytes);
                    if (CACHE.size() > 48) CACHE.remove(CACHE.keySet().iterator().next());
                }
                return bytes;
            } finally {
                DECODERS.release();
            }
        } catch (IOException | IllegalArgumentException ex) {
            return null;
        }
    }

    private static byte[] resize(Path file) throws IOException {
        try (var input = new MemoryCacheImageInputStream(Files.newInputStream(file))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return null;
            var reader = readers.next();
            try {
                reader.setInput(input);
                int w = reader.getWidth(0), h = reader.getHeight(0);
                int edge = Math.max(w,h);
                if (edge <= 720 || (long) w*h > 24000000) return null;
                var params = reader.getDefaultReadParam();
                int step = Math.max(1, edge/720);
                params.setSourceSubsampling(step,step,0,0);
                var thumb = new BufferedImage(Math.max(1,720*w/edge), Math.max(1,720*h/edge),
                        BufferedImage.TYPE_INT_RGB);
                var g = thumb.createGraphics();
                try {
                    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    g.drawImage(reader.read(0,params),0,0,thumb.getWidth(),thumb.getHeight(),null);
                } finally {
                    g.dispose();
                }
                var output = new ByteArrayOutputStream();
                return ImageIO.write(thumb,"jpg",output) ? output.toByteArray() : null;
            } finally {
                reader.dispose();
            }
        }
    }
}
