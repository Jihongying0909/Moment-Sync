package com.momentsync.moderation;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import com.momentsync.web.ApiException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
class DatabaseContentPolicy implements ContentPolicy {
    private static final Pattern IGNORED = Pattern.compile("[\\p{Z}\\s\\p{Cf}]+");
    private final SensitiveWordRepository words;
    private final AtomicReference<Snapshot> snapshot = new AtomicReference<>(new Snapshot(null));

    DatabaseContentPolicy(SensitiveWordRepository words) {
        this.words = words;
    }

    @Override
    public void check(String text) {
        String normalized = normalize(text == null ? "" : text);
        if (!normalized.isEmpty() && activeWords().stream().anyMatch(normalized::contains)) {
            throw new ApiException(422, 42201, "内容含有不适宜词语，请修改后重试");
        }
    }

    static String normalize(String text) {
        return IGNORED.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT))
                .replaceAll("");
    }

    private List<String> activeWords() {
        while (true) {
            var current = snapshot.get();
            if (current.words() != null) return current.words();
            var loaded = words.readActiveWords().stream().map(DatabaseContentPolicy::normalize)
                    .filter(word -> !word.isEmpty()).distinct().toList();
            // A committed change during the read replaces the marker and makes this result stale.
            if (snapshot.compareAndSet(current, new Snapshot(loaded))) return loaded;
        }
    }

    @TransactionalEventListener
    void invalidate(SensitiveWords.Changed event) {
        snapshot.set(new Snapshot(null));
    }

    private record Snapshot(List<String> words) {}
}
