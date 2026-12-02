package com.momentsync.agent;

import java.time.LocalDate;
import java.util.List;

/** Adapter for the Week 2 post search service. Results are ordered post IDs. */
@FunctionalInterface
public interface AgentSearch {
    List<Long> find(long viewer, Criteria criteria, int limit);

    record Criteria(String keyword, boolean mineOnly, Long authorId, Long tagId, Long circleId,
                    LocalDate createdFrom, LocalDate createdTo, LocalDate eventFrom, LocalDate eventTo,
                    String mood, String campusLocation, String mediaType) {}
}
