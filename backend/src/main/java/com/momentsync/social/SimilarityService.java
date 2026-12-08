package com.momentsync.social;

import com.momentsync.post.PostVisibility;

import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional(readOnly = true)
public class SimilarityService {
    private final NamedParameterJdbcTemplate jdbc;

    SimilarityService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Match(
            String userId,
            String nickname,
            int similarityPercent,
            Map<String, List<String>> common) {}

    private enum Feature {
        TAG(40),
        CIRCLE(30),
        LOCATION(20),
        INTERACTION(10);
        final int weight;

        Feature(int weight) {
            this.weight = weight;
        }
    }

    private record Profile(String nickname, Map<Feature, Set<String>> features) {}

    public List<Match> recommend(long viewer) {
        return matches(viewer, List.of());
    }

    public Optional<Match> compare(long viewer, long other) {
        if (viewer == other) return Optional.empty();
        return matches(viewer, List.of(viewer, other)).stream().findFirst();
    }

    /** Score a known candidate set in one batch, using the same weights as recommendations. */
    public List<Match> compareCandidates(long viewer, Collection<Long> candidates) {
        if (candidates.isEmpty()) return List.of();
        var participants = new LinkedHashSet<>(candidates);
        participants.add(viewer);
        return matches(viewer, List.copyOf(participants));
    }

    private List<Match> matches(long viewer, List<Long> participants) {
        Map<String, Object> params = new HashMap<>();
        params.put("now", PostVisibility.now());
        if (!participants.isEmpty()) params.put("participants", participants);
        var profiles = new LinkedHashMap<Long, Profile>();
        jdbc.query(
                "SELECT id,nickname FROM `user` WHERE status='ACTIVE'"
                        + (participants.isEmpty() ? "" : " AND id IN (:participants)") + " ORDER BY id",
                params,
                (RowCallbackHandler)
                        rs ->
                                profiles.put(
                                        rs.getLong(1),
                                        new Profile(
                                                rs.getString(2), new EnumMap<>(Feature.class))));
        load(
                profiles,
                Feature.TAG,
                params, "i.user_id",
                "SELECT i.user_id,t.name FROM user_interest_tag i JOIN tag t ON t.id=i.tag_id WHERE"
                    + " t.status='ACTIVE'");
        load(
                profiles,
                Feature.TAG,
                params, "p.user_id",
                "SELECT p.user_id,t.name FROM post p JOIN post_tag x ON x.post_id=p.id JOIN tag t"
                    + " ON t.id=x.tag_id WHERE t.status='ACTIVE' AND "
                        + PostVisibility.PUBLIC);
        load(
                profiles,
                Feature.CIRCLE,
                params, "m.user_id",
                "SELECT m.user_id,c.name FROM circle_member m JOIN circle c ON c.id=m.circle_id"
                    + " WHERE c.status='ACTIVE'");
        load(
                profiles,
                Feature.LOCATION,
                params, "p.user_id",
                "SELECT p.user_id,p.campus_location FROM post p WHERE p.campus_location IS NOT NULL"
                    + " AND "
                        + PostVisibility.PUBLIC);
        load(
                profiles,
                Feature.INTERACTION,
                params, "c.user_id",
                "SELECT c.user_id,p.id FROM comment c JOIN post p ON p.id=c.post_id WHERE"
                    + " c.status='PUBLISHED' AND "
                        + PostVisibility.PUBLIC);
        load(
                profiles,
                Feature.INTERACTION,
                params, "r.user_id",
                "SELECT r.user_id,p.id FROM post_reaction r JOIN post p ON p.id=r.post_id WHERE"
                    + " r.reaction_type<>'FAVORITE' AND "
                        + PostVisibility.PUBLIC);
        Profile self = profiles.get(viewer);
        if (self == null) return List.of();
        var result = new ArrayList<Match>();
        profiles.forEach(
                (id, other) -> {
                    if (id == viewer) return;
                    double score = 0;
                    Map<String, List<String>> common = new LinkedHashMap<>();
                    for (var feature : Feature.values()) {
                        var a = self.features.getOrDefault(feature, Set.of());
                        var b = other.features.getOrDefault(feature, Set.of());
                        var shared = new TreeSet<>(a);
                        shared.retainAll(b);
                        int union = a.size() + b.size() - shared.size();
                        if (union > 0) score += feature.weight * (double) shared.size() / union;
                        common.put(feature.name(), List.copyOf(shared));
                    }
                    if (score > 0)
                        result.add(
                                new Match(
                                        id.toString(),
                                        other.nickname,
                                        (int) Math.round(score),
                                        common));
                });
        result.sort(
                Comparator.comparingInt(Match::similarityPercent)
                        .reversed()
                        .thenComparing(Match::userId));
        return List.copyOf(result);
    }

    private void load(Map<Long, Profile> profiles, Feature feature, Map<String, ?> params, String userColumn, String sql) {
        jdbc.query(
                sql + (params.containsKey("participants") ? " AND " + userColumn + " IN (:participants)" : ""),
                params,
                (RowCallbackHandler)
                        rs -> {
                            Profile profile = profiles.get(rs.getLong(1));
                            if (profile != null)
                                profile.features
                                        .computeIfAbsent(feature, ignored -> new HashSet<>())
                                        .add(rs.getString(2));
                        });
    }
}
