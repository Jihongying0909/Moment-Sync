package com.momentsync.config;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class CampusOptions {
    private final JdbcClient jdbc;
    private final List<String> moods;
    private final List<String> locations;

    CampusOptions(JdbcClient jdbc,
            @Value("${moment.campus.moods:开心,平静,期待,充实,疲惫,难过}") List<String> moods,
            @Value("${moment.campus.locations:图书馆,运动场,活动中心,教学楼,食堂,宿舍}") List<String> locations) {
        this.jdbc = jdbc;
        this.moods = normalize(moods, 30);
        this.locations = normalize(locations, 100);
    }

    private static List<String> normalize(List<String> values, int maxLength) {
        var result = values.stream().map(String::strip).filter(s -> !s.isEmpty()).distinct().toList();
        if (result.isEmpty() || result.stream().anyMatch(s -> s.length() > maxLength)) {
            throw new IllegalArgumentException("校园配置不能为空或超出数据库字段长度");
        }
        return result;
    }

    public List<Tag> tags() {
        return jdbc.sql("SELECT id,name FROM tag WHERE status='ACTIVE' ORDER BY id")
                .query((rs, row) -> new Tag(rs.getString("id"), rs.getString("name"))).list();
    }

    public List<String> moods() {
        return moods;
    }

    public List<String> locations() {
        return locations;
    }

    public record Tag(String id, String name) {}
}
