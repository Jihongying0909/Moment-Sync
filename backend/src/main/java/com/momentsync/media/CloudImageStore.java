package com.momentsync.media;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name="moment.cloud.images", havingValue="true")
final class CloudImageStore {
    private final JdbcTemplate jdbc;

    CloudImageStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        jdbc.execute("""
            CREATE TABLE IF NOT EXISTS moment_image_bytes (
                asset_key VARCHAR(64) CHARACTER SET ascii PRIMARY KEY,
                body MEDIUMBLOB NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB
            """);
    }

    void put(String key, Path file) throws IOException {
        jdbc.update("INSERT INTO moment_image_bytes(asset_key,body) VALUES(?,?)", key, Files.readAllBytes(file));
    }

    // The container disk is just a cache. Publish restored files atomically.
    void restore(String key, Path file) {
        byte[] data = jdbc.query("SELECT body FROM moment_image_bytes WHERE asset_key=?",
                rs -> rs.next() ? rs.getBytes(1) : null, key);
        if (data == null) return;
        try {
            Files.createDirectories(file.getParent());
            Path tmp = Files.createTempFile(file.getParent(), "restore-", ".tmp");
            try {
                Files.write(tmp, data);
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }
}
