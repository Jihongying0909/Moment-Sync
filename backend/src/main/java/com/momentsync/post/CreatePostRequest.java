package com.momentsync.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.memory.Inputs;
import com.momentsync.web.ApiException;

import java.net.URI;
import java.time.*;
import java.util.*;

record CreatePostRequest(
        String title,
        String content,
        String imageUrl,
        String mood,
        String campusLocation,
        List<Long> tagIds,
        List<Media> media,
        LocalDate eventDate,
        String visibility,
        Long circleId,
        LocalDateTime unlockAt,
        Long scenerySpotId) {
    record Media(String type, String url, int sortOrder) {}

    static CreatePostRequest from(JsonNode body) {
        Inputs.object(body);
        String image = url(Inputs.text(body, "imageUrl", 2000, false));
        List<Media> media = new ArrayList<>();
        JsonNode a = body.get("media");
        if (a != null && !a.isNull()) {
            if (!a.isArray() || a.size() > 9) throw ApiException.invalid("每条印记最多 9 个媒体");
            for (JsonNode item : a) {
                Inputs.object(item);
                String type = Inputs.text(item, "type", 10, true);
                if (!Set.of("IMAGE", "VIDEO").contains(type)) throw ApiException.invalid("未知媒体类型");
                media.add(
                        new Media(
                                type,
                                url(Inputs.text(item, "url", 2000, true)),
                                Inputs.integer(item, "sortOrder", media.size(), 8)));
            }
            if (media.stream().filter(m -> m.type().equals("VIDEO")).count() > 1)
                throw ApiException.invalid("每条印记最多 1 个视频");
            if (media.stream().map(Media::sortOrder).distinct().count() != media.size())
                throw ApiException.invalid("媒体排序值不能重复");
            media.sort(Comparator.comparingInt(Media::sortOrder));
        } else if (image != null) media.add(new Media("IMAGE", image, 0));
        String date = Inputs.text(body, "eventDate", 10, false),
                unlock = Inputs.text(body, "unlockAt", 30, false);
        return new CreatePostRequest(
                Inputs.text(body, "title", 100, true),
                Inputs.text(body, "content", 2000, true),
                image,
                Inputs.text(body, "mood", 30, false),
                Inputs.text(body, "campusLocation", 100, false),
                Inputs.ids(body, "tagIds", 5),
                List.copyOf(media),
                date == null ? null : Inputs.date(date),
                Inputs.visibility(body),
                Inputs.id(body, "circleId"),
                unlock == null ? null : Inputs.time(unlock),
                scenerySpotId(body));
    }

    private static Long scenerySpotId(JsonNode body) {
        if (!body.hasNonNull("scenerySpotId")) return null;
        return Inputs.id(Inputs.text(body, "scenerySpotId", 19, true));
    }

    private static final java.util.regex.Pattern CLOUD_VIDEO_URL =
            java.util.regex.Pattern.compile(
                    "^cloud://[A-Za-z0-9._-]+/videos/[A-Za-z0-9/_.-]{1,260}\\.(?:mp4|mov|m4v)$",
                    java.util.regex.Pattern.CASE_INSENSITIVE);

    static String url(String s) {
        if (s == null) return null;
        if (s.length() > 500 && !s.contains("/api/files/assets/"))
            throw ApiException.invalid("媒体地址过长");
        if (CLOUD_VIDEO_URL.matcher(s).matches() && !s.contains("..")) {
            return s;
        }
        try {
            URI u = URI.create(s);
            if (s.startsWith("/") && !s.startsWith("//")
                    || Set.of("http", "https").contains(Objects.toString(u.getScheme(), ""))
                            && u.getHost() != null
                            && u.getUserInfo() == null) return s;
        } catch (IllegalArgumentException ignored) {
        }
        throw ApiException.invalid("媒体引用须为上传后的 HTTP(S) 地址、云存储视频地址或站内路径");
    }
}
