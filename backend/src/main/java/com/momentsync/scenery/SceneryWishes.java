package com.momentsync.scenery;

import com.momentsync.social.SimilarityService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@Transactional
class SceneryWishes {
    private final JdbcTemplate jdbc;
    private final ScenerySpots spots;
    private final SimilarityService similarity;

    SceneryWishes(JdbcTemplate jdbc, ScenerySpots spots, SimilarityService similarity) {
        this.jdbc = jdbc;
        this.spots = spots;
        this.similarity = similarity;
    }

    record Result(boolean wished, long wishUserCount, List<MatchedUser> matchedUsers) {}
    record MatchedUser(String userId, String nickname, String avatar, int similarityScore) {}
    private record Candidate(long id, String nickname, String avatar) {}

    Result set(long viewer, long spotId, Integer month) {
        spots.requireSpot(spotId, true);
        jdbc.update("""
                INSERT INTO scenery_wish(user_id,spot_id,target_month,notified) VALUES(?,?,?,0)
                ON DUPLICATE KEY UPDATE target_month=?,notified=0
                """, viewer, spotId, month, month);
        return result(viewer, spotId, true);
    }

    Result remove(long viewer, long spotId) {
        spots.requireSpot(spotId, true);
        jdbc.update("DELETE FROM scenery_wish WHERE user_id=? AND spot_id=?", viewer, spotId);
        return result(viewer, spotId, false);
    }

    private Result result(long viewer, long spotId, boolean wished) {
        long count = jdbc.queryForObject("SELECT COUNT(*) FROM scenery_wish WHERE spot_id=?", Long.class, spotId);
        var candidates = jdbc.query("""
                SELECT u.id,u.nickname,u.avatar_url FROM scenery_wish w JOIN `user` u ON u.id=w.user_id
                WHERE w.spot_id=? AND w.user_id<>? AND u.status='ACTIVE' ORDER BY u.id
                """, (rs, n) -> new Candidate(rs.getLong(1), rs.getString(2), rs.getString(3)), spotId, viewer);
        if (candidates.isEmpty()) return new Result(wished, count, List.of());

        Map<String, Integer> scores = similarity.compareCandidates(viewer, candidates.stream().map(Candidate::id).toList())
                .stream().collect(Collectors.toMap(SimilarityService.Match::userId, SimilarityService.Match::similarityPercent));
        // The existing score service omits zero matches. Keep them when the wish itself is shared.
        var matches = candidates.stream().map(c -> {
            String id = Long.toString(c.id());
            return new MatchedUser(id, c.nickname(), c.avatar(), scores.getOrDefault(id, 0));
        }).sorted(Comparator.comparingInt(MatchedUser::similarityScore).reversed()).limit(10).toList();
        return new Result(wished, count, matches);
    }
}
