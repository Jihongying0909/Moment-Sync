package com.momentsync.agent;

import java.util.List;

/** Adapter for Week 2 similarity recommendations calculated from public data. */
@FunctionalInterface
public interface AgentRecommendation {
    List<Match> find(long viewer, int limit);

    record Match(long userId, int similarityPercent, List<String> commonPoints, String reason) {}
}
