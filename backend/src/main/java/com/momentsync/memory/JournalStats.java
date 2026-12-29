package com.momentsync.memory;

import com.momentsync.post.PostResponse;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashSet;
import java.util.List;
import java.util.TreeSet;

/** Calculated from the viewer's published, unlocked entries, independent of display filters. */
record JournalStats(LocalDate today, int days, int streak, int longest, int photos, int places,
                    int months, long comments, int experience, String level, String prompt,
                    boolean done, List<String> anniversaries) {
    private static final List<String> TITLES = List.of("初遇小拾", "校园旅伴", "拾光摄影师", "记忆收藏家", "时光守护者");
    private static final List<String> PROMPTS = List.of("拍下今天的第一束光", "记下路过的一棵树",
        "写给今天遇见的一位同学", "收藏一处安静的角落", "晒晒今天的校园晚餐", "拍一张天空的照片", "记住这周最开心的一刻");

    private static LocalDate day(PostResponse post) {
        return LocalDate.parse(post.eventDate() == null ? post.createdAt().substring(0,10) : post.eventDate());
    }

    static JournalStats from(List<PostResponse> posts, LocalDate today) {
        var dates = new TreeSet<LocalDate>();
        var places = new HashSet<String>();
        var months = new HashSet<YearMonth>();
        int photos = 0;
        long comments = 0;
        for (var post : posts) {
            var date = day(post);
            dates.add(date);
            months.add(YearMonth.from(date));
            if (post.scenerySpotId() != null) places.add(post.scenerySpotId());
            if ((post.imageUrl() != null && !post.imageUrl().isBlank()) ||
                    post.media() != null && post.media().stream().anyMatch(m -> "IMAGE".equals(m.type()))) photos++;
            comments += post.commentCount();
        }
        LocalDate prev = null;
        int run = 0, longest = 0, current = 0;
        for (var date : dates) {
            run = date.minusDays(1).equals(prev) ? run+1 : 1;
            longest = Math.max(longest, run);
            if (date.equals(today) || date.equals(today.minusDays(1))) current = run;
            prev = date;
        }
        int xp = dates.size()*10 + photos*2 + places.size()*5;
        return new JournalStats(today, dates.size(), current, longest, photos, places.size(), months.size(),
            comments, xp, TITLES.get(xp>=500 ? 4 : xp>=200 ? 3 : xp>=80 ? 2 : xp>=30 ? 1 : 0),
            PROMPTS.get(today.getDayOfWeek().getValue()-1), dates.contains(today),
            posts.stream().filter(p -> day(p).equals(today.minusYears(1))).map(PostResponse::id).toList());
    }
}
