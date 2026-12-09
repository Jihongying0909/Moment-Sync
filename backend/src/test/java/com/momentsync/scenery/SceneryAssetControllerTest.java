package com.momentsync.scenery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;

import com.momentsync.web.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class SceneryAssetControllerTest {
    @TempDir Path uploads;
    private SceneryAssetController controller;

    @BeforeEach
    void setUp() throws Exception {
        Path scenery = Files.createDirectories(uploads.resolve("scenery"));
        Files.write(scenery.resolve("map-yuehai.jpg"), new byte[]{1});
        Files.write(scenery.resolve("cover.webp"), new byte[]{2});
        Files.writeString(scenery.resolve("notes.txt"), "not an image");
        Files.writeString(uploads.resolve("secret.txt"), "outside scenery");
        controller = new SceneryAssetController(uploads.toString());
    }

    @Test
    void servesOnlyKnownImageTypesWithPublicCacheHeaders() {
        var response = controller.asset("map-yuehai.jpg");
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        assertThat(response.getHeaders().getContentType().toString()).isEqualTo("image/jpeg");
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("public, max-age=604800");
        assertThat(response.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(response.getBody()).isNotNull();

        assertThat(controller.asset("cover.webp").getHeaders().getContentType().toString()).isEqualTo("image/webp");
    }

    @Test
    void rejectsTraversalMissingAndUnknownTypes() {
        assertNotFound("../secret.txt");
        assertNotFound("missing.jpg");
        assertNotFound("notes.txt");
        assertNotFound("");
    }

    private void assertNotFound(String path) {
        assertThatThrownBy(() -> controller.asset(path))
                .isInstanceOf(ApiException.class)
                .satisfies(error -> assertThat(((ApiException) error).status()).isEqualTo(404));
    }
}
