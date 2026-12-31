package com.momentsync.agent;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Set;

record ChatPlan(Intent intent, AgentSearch.Criteria criteria, String title, String description, String reply) {
    enum Intent { SEARCH, SIMILAR_USERS, STORY_DRAFT, SCENERY, GENERAL }

    static ChatPlan from(ModelOutput model) {
        try {
            var intent = Intent.valueOf(model.text("intent", 20));
            return switch (intent) {
                case GENERAL -> new ChatPlan(intent, null, "", "", model.text("reply", 600));
                case SIMILAR_USERS, SCENERY -> new ChatPlan(intent, null, "", "", "");
                case SEARCH -> new ChatPlan(intent, criteria(model, false), "", "", "");
                case STORY_DRAFT -> new ChatPlan(intent, criteria(model, true),
                        model.text("storyTitle", 100), model.text("storyDescription", 500), "");
            };
        } catch (IllegalArgumentException | DateTimeParseException exception) {
            throw ModelClient.unavailable(model.unavailable());
        }
    }

    private static AgentSearch.Criteria criteria(ModelOutput model, boolean story) {
        var ownField = model.data().path("mineOnly");
        if (!ownField.isMissingNode() && !ownField.isNull() && !ownField.isBoolean()) {
            throw ModelClient.unavailable(model.unavailable());
        }
        boolean own = story || ownField.booleanValue();
        String media = model.text("mediaType", 10);
        if (!media.isEmpty() && !Set.of("TEXT", "IMAGE", "VIDEO").contains(media)) {
            throw ModelClient.unavailable(model.unavailable());
        }
        LocalDate createdFrom = date(model.text("createdFrom", 10));
        LocalDate createdTo = date(model.text("createdTo", 10));
        LocalDate eventFrom = date(model.text("eventFrom", 10));
        LocalDate eventTo = date(model.text("eventTo", 10));
        if ((createdFrom != null && createdTo != null && createdFrom.isAfter(createdTo))
                || (eventFrom != null && eventTo != null && eventFrom.isAfter(eventTo))) {
            throw ModelClient.unavailable(model.unavailable());
        }
        return new AgentSearch.Criteria(model.text("keyword", 100), own,
                own ? null : id(model.text("authorId", 19)), id(model.text("tagId", 19)), id(model.text("circleId", 19)),
                createdFrom, createdTo, eventFrom, eventTo,
                model.text("mood", 30), model.text("campusLocation", 100), media);
    }

    private static Long id(String value) {
        if (value.isEmpty()) return null;
        long id = Long.parseLong(value);
        if (id <= 0) throw new IllegalArgumentException("ID must be positive");
        return id;
    }

    private static LocalDate date(String value) {
        return value.isEmpty() ? null : LocalDate.parse(value);
    }
}
