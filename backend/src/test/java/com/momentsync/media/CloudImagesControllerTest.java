package com.momentsync.media;

import com.momentsync.media.CloudImagesController.Segment;
import com.momentsync.web.ApiException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CloudImagesControllerTest {
    private final AtomicLong user = new AtomicLong(42);
    private final ImageStorage storage = mock(ImageStorage.class);
    private final PublicImages visible = mock(PublicImages.class);
    private final MediaAssets assets = mock(MediaAssets.class);
    private final CloudImagesController controller = new CloudImagesController(storage, visible, user::get, assets);

    @Test
    void assembleOnlyMatchingSegmentsAndKeepPostTicket() throws Exception {
        var first = new Segment("upload-01", 0, 2, "POST", "YW");
        var last = new Segment("upload-01", 1, 2, "POST", "Jj");
        assertThrows(ApiException.class, () -> controller.segment(last));
        assertNull(controller.segment(first).data());
        user.set(43);
        assertThrows(ApiException.class, () -> controller.segment(last));
        user.set(42);
        assertThrows(ApiException.class, () -> controller.segment(new Segment("upload-01", 1, 3, "POST", "Jj")));
        assertThrows(ApiException.class, () -> controller.segment(new Segment("upload-01", 1, 2, null, "Jj")));
        verifyNoInteractions(storage, assets);
        when(storage.saveStream(any())).thenAnswer(call -> {
            assertArrayEquals(new byte[]{97, 98, 99}, call.getArgument(0, InputStream.class).readAllBytes());
            return "saved.jpg";
        });
        when(assets.register("saved.jpg", 42L, "IMAGE", true)).thenReturn("saved.jpg?ticket=test");
        assertEquals("saved.jpg?ticket=test", controller.segment(last).data().imageUrl());
        assertThrows(ApiException.class, () -> controller.segment(last));
    }

    @Test
    void downloadTwoPartsAndCheckVisibilityEachTime(@TempDir Path dir) throws Exception {
        String name = "12345678-1234-4321-8abc-123456789abc.jpg";
        byte[] bytes = new byte[480 * 1024 + 1];
        bytes[bytes.length - 1] = 12;
        when(visible.requireReadable(name)).thenReturn(Files.write(dir.resolve(name), bytes));
        var first = controller.read("images", name, null, 0).data();
        var last = controller.read("images", name, null, 1).data();
        assertTrue(first.more());
        assertFalse(last.more());
        assertArrayEquals(bytes, Base64.getDecoder().decode(first.base64() + last.base64()));
        verify(visible, times(2)).requireReadable(name);
        assertThrows(ApiException.class, () -> controller.read("images", name, null, 2));
    }

    @Test
    void readSceneryPrefersMiniJpgAndSupportsBatchWithBudget(@TempDir Path dir) throws Exception {
        Path sceneryDir = Files.createDirectories(dir.resolve("scenery"));
        Path miniDir = Files.createDirectories(dir.resolve("scenery-mini"));
        byte[] origWebp = "orig-webp-bytes".getBytes();
        byte[] miniJpg = new byte[]{(byte) 0xFF, (byte) 0xD8, 1, 2, 3};
        byte[] fallbackPng = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47};
        Files.write(sceneryDir.resolve("szu-real-01.webp"), origWebp);
        Files.write(miniDir.resolve("szu-real-01.jpg"), miniJpg);
        Files.write(sceneryDir.resolve("spot-inner-01.png"), fallbackPng);

        CloudImagesController sceneryController = new CloudImagesController(storage, visible, user::get, assets, dir.toString());

        var single = sceneryController.readScenery("szu-real-01.webp", 0, false).data();
        assertFalse(single.more());
        assertEquals("jpg", single.ext());
        assertArrayEquals(miniJpg, Base64.getDecoder().decode(single.base64()));

        var hdSingle = sceneryController.readScenery("szu-real-01.webp", 0, true).data();
        assertEquals("webp", hdSingle.ext());
        assertArrayEquals(origWebp, Base64.getDecoder().decode(hdSingle.base64()));

        var fallback = sceneryController.readScenery("spot-inner-01.png", 0, false).data();
        assertEquals("png", fallback.ext());
        assertArrayEquals(fallbackPng, Base64.getDecoder().decode(fallback.base64()));

        assertThrows(ApiException.class, () -> sceneryController.readScenery("../secret.jpg", 0, false));

        var batch = sceneryController.readSceneryBatch(
                new CloudImagesController.SceneryBatchRequest(java.util.List.of("szu-real-01.webp", "spot-inner-01.png", "missing.webp"))
        ).data();
        assertEquals(2, batch.items().size());
        assertEquals("jpg", batch.items().get("szu-real-01.webp").ext());
        assertEquals("png", batch.items().get("spot-inner-01.png").ext());
        assertTrue(batch.remaining().isEmpty());
    }
}
