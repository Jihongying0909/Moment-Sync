package com.momentsync.media;

import java.io.IOException;
import java.nio.file.Files;
import java.util.Base64;

import com.momentsync.web.ApiException;
import org.springframework.stereotype.Service;

@Service
public class ImageReviewPreview {
    private final ImageStorage storage;

    ImageReviewPreview(ImageStorage storage) {
        this.storage = storage;
    }

    /** Review details are authenticated. Embed a local image without reopening its public URL. */
    public String forAdminDetail(String imageUrl) {
        String name = storage.localFileName(imageUrl);
        if (name == null) return imageUrl;
        try {
            var file = storage.find(name);
            if (Files.size(file) > ImageStorage.MAX_BYTES) return null;
            String mediaType = name.endsWith(".png") ? "image/png" : "image/jpeg";
            return "data:" + mediaType + ";base64," + Base64.getEncoder().encodeToString(Files.readAllBytes(file));
        } catch (IOException exception) {
            return null;
        } catch (ApiException exception) {
            if (exception.status() != 404) throw exception;
            return null;
        }
    }
}
