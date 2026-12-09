package com.momentsync.media;

import java.nio.file.Path;

import com.momentsync.web.ApiException;
import org.springframework.stereotype.Component;

/** The same public image must be readable both when sending its URL and when downloading it. */
@Component
public class PublicImages {
    private final ImageStorage storage;
    private final PostImageVisibility visibility;
    private final MediaAssets assets;

    PublicImages(ImageStorage storage, PostImageVisibility visibility, MediaAssets assets) {
        this.storage = storage;
        this.visibility = visibility;
        this.assets = assets;
    }

    public Path requireReadable(String name) {
        Path file = storage.find(name);
        visibility.requireReadable(name);
        if (!assets.anonymousAllowed(name)) throw new ApiException(404, 40401, "图片不存在");
        return file;
    }
}
