package com.momentsync.media;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Path;
import java.util.Random;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class FeedPreviewTest {
    @Test
    void resizesOnlyLargeJpegAndReusesResult(@TempDir Path dir) throws Exception {
        var file = dir.resolve("demo.jpg");
        var picture = new BufferedImage(1440,900,BufferedImage.TYPE_INT_RGB);
        var random = new Random(42);
        for (int y=0;y<900;y++) for (int x=0;x<1440;x++) picture.setRGB(x,y,random.nextInt());
        ImageIO.write(picture,"jpg",file.toFile());
        var bytes = FeedPreview.jpeg(file);
        assertNotNull(bytes);
        assertSame(bytes,FeedPreview.jpeg(file));
        var thumb = ImageIO.read(new ByteArrayInputStream(bytes));
        assertEquals(720,thumb.getWidth());
        assertEquals(450,thumb.getHeight());
        assertEquals(1440,ImageIO.read(file.toFile()).getWidth());
        assertNull(FeedPreview.jpeg(dir.resolve("other.png")));
        assertNull(FeedPreview.jpeg(dir.resolve("missing.jpg")));
    }
}
