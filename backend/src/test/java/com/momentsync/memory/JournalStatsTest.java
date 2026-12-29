package com.momentsync.memory;

import com.momentsync.post.PostResponse;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class JournalStatsTest {
    private PostResponse post(String id,String day) {
        return new PostResponse(id,"","",null,"photo",null,null,List.of(),2,day,0,0,0,day,null);
    }

    @Test void countsDaysNotPostsAndHandlesLeapDay() {
        var stats=JournalStats.from(List.of(post("1","2024-02-28"),post("2","2024-02-29"),
                post("3","2024-02-29"),post("4","2023-02-28")), LocalDate.of(2024,2,29));
        assertEquals(3,stats.days());
        assertEquals(2,stats.streak());
        assertEquals(38,stats.experience());
        assertEquals(List.of("4"),stats.anniversaries());
        assertTrue(stats.done());
    }

    @Test void doesNotCountAnExpiredStreakAsCurrent() {
        var today=LocalDate.of(2026,1,3);
        var stats=JournalStats.from(List.of(post("1","2025-12-31"),post("2","2026-01-01")),today);
        assertEquals(2,stats.longest());
        assertEquals(0,stats.streak());
        assertFalse(JournalStats.from(List.of(),today).done());
    }
}
