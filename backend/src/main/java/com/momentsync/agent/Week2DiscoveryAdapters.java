package com.momentsync.agent;

import com.momentsync.post.PostRepository;
import com.momentsync.social.SimilarityService;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.*;

@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(
        name = "moment.agent.discovery-enabled",
        havingValue = "true",
        matchIfMissing = true)
@Configuration
class Week2DiscoveryAdapters {
    @Bean
    AgentSearch week2AgentSearch(PostRepository posts) {
        return (viewer, c, limit) -> {
            var filters = new HashMap<String, String>();
            if (c.mineOnly()) filters.put("authorId", Long.toString(viewer));
            else put(filters, "authorId", c.authorId());
            put(filters, "circleId", c.circleId());
            put(filters, "publishedFrom", c.createdFrom());
            put(filters, "publishedTo", c.createdTo());
            put(filters, "eventFrom", c.eventFrom());
            put(filters, "eventTo", c.eventTo());
            put(filters, "mood", c.mood());
            put(filters, "campusLocation", c.campusLocation());
            put(filters, "mediaType", c.mediaType());
            return posts
                    .search(
                            viewer,
                            c.keyword(),
                            c.tagId(),
                            1,
                            Math.max(1, Math.min(50, limit)),
                            filters,
                            "latest")
                    .items()
                    .stream()
                    .map(p -> Long.parseLong(p.id()))
                    .toList();
        };
    }

    @Bean
    AgentRecommendation week2AgentRecommendation(SimilarityService similarity) {
        return (viewer, limit) ->
                similarity.recommend(viewer).stream()
                        .limit(Math.max(0, limit))
                        .map(m ->
                                new AgentRecommendation.Match(
                                        Long.parseLong(m.userId()),
                                        m.similarityPercent(),
                                        readableCommonPoints(m.common()),
                                        "按公开标签、圈子、地点和互动计算"))
                        .toList();
    }

    static List<String> readableCommonPoints(Map<String, List<String>> common) {
        if (common == null || common.isEmpty()) return List.of();
        var points = new LinkedHashSet<String>();
        common.forEach((key, values) -> {
            if (values == null || values.isEmpty()) return;
            if ("INTERACTION".equals(key)) {
                points.add("共同互动过 " + values.size() + " 篇印记");
            } else {
                for (String value : values) {
                    if (value != null && !value.isBlank()) {
                        points.add(value.strip());
                    }
                }
            }
        });
        return List.copyOf(points);
    }

    private static void put(Map<String, String> values, String key, Object value) {
        if (value != null) values.put(key, value.toString());
    }
}
