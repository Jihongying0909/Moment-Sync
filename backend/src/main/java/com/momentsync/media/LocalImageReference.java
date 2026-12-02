package com.momentsync.media;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.regex.Pattern;

final class LocalImageReference {
    static final String ROUTE = "/api/files/images/";
    private static final Pattern FILE_NAME = Pattern.compile(
            "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.(jpg|png)");

    private LocalImageReference() {}

    static String name(String reference) {
        String path = path(reference);
        if (path == null) return null;
        int start = path.lastIndexOf(ROUTE);
        if (start < 0) return null;
        String name = path.substring(start + ROUTE.length());
        return validName(name) ? name : null;
    }

    static String path(String reference) {
        if (reference == null) return null;
        try {
            String path = URI.create(reference).getPath();
            // Decode percent escapes before resolving dot segments, just as when resolving the file route.
            return path == null ? null : new URI(null, null, path, null).normalize().getPath();
        } catch (IllegalArgumentException | URISyntaxException ignored) {
            return null;
        }
    }

    static boolean validName(String name) {
        return FILE_NAME.matcher(name).matches();
    }
}
