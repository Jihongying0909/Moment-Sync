package com.momentsync.chat;

import java.util.Collection;
import java.util.Map;

/** Canonical visibility adapter seam. Omit the bean until the post visibility module is available.
 * Missing IDs mean inaccessible/deleted. Resolve separately for every viewer; never reuse a sender preview.
 * Implementations must batch the supplied IDs and return only safe preview fields. */
@FunctionalInterface
public interface ChatPostCards {
    Map<Long, PostCardPreview> resolve(long viewerId, Collection<Long> postIds);
}
