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
}
