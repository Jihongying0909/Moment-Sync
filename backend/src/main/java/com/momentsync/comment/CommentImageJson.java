package com.momentsync.comment;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;

public final class CommentImageJson {
    private CommentImageJson() {}

    public static List<String> parse(String stored, ObjectMapper json) {
        if (stored == null || stored.isBlank()) return List.of();
        try {
            var sources = json.readTree(stored);
            if (!sources.isArray()) throw new IllegalStateException("评论图片格式无效");
            var images = new ArrayList<String>();
            for (var source : sources) images.add(source.asText());
            return List.copyOf(images);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("评论图片数据无效", e);
        }
    }
}
