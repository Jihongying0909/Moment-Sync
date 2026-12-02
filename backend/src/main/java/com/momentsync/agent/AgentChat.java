package com.momentsync.agent;

import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.stereotype.Service;

@Service
class AgentChat {
    private static final String UNAVAILABLE = "拾光助手暂不可用";
    private static final String INSTRUCTIONS = """
            你是校园记录的对话助手。只输出一个 JSON 对象，不使用 Markdown。
            根据最新消息与 history，把 intent 设为 SEARCH（找印记）、SIMILAR_USERS（找同频用户）、
            STORY_DRAFT（整理故事集草稿）或 GENERAL（普通对话）。
            查印记时可给 keyword、mineOnly（明确找自己的记录时为 true）、authorId、tagId、circleId、
            createdFrom、createdTo、eventFrom、eventTo、mood、campusLocation、mediaType（TEXT、IMAGE 或 VIDEO）。
            ID 使用字符串，日期按 yyyy-MM-dd，可用 today 推算相对日期。只输出有依据的筛选条件。
            故事集可给 storyTitle（最多100字）和 storyDescription（最多500字）。不要猜测任何印记或用户 ID。
            GENERAL 可给 reply（最多600字）。只有后端能查询数据，也由用户在界面上确认写操作。
            """;

    private final ModelClient model;
    private final ObjectProvider<AgentSearch> search;
    private final ObjectProvider<AgentRecommendation> recommendations;
    private final AgentResults results;

    AgentChat(ModelClient model, ObjectProvider<AgentSearch> search,
            ObjectProvider<AgentRecommendation> recommendations, AgentResults results) {
        this.model = model;
        this.search = search;
        this.recommendations = recommendations;
        this.results = results;
    }

    Result chat(long viewer, ChatInput input) {
        var output = model.complete(INSTRUCTIONS,
                Map.of("input", input, "today", PostVisibility.now().toLocalDate().toString()), UNAVAILABLE);
        var plan = ChatPlan.from(new ModelOutput(output, UNAVAILABLE));
        return switch (plan.intent()) {
            case SEARCH, STORY_DRAFT -> posts(viewer, plan);
            case SIMILAR_USERS -> similarUsers(viewer, plan.intent());
            case GENERAL -> {
                if (plan.reply().isEmpty()) throw ModelClient.unavailable(UNAVAILABLE);
                yield new Result(plan.reply(), plan.intent(), List.of(), List.of(), null, false);
            }
        };
    }

    private Result posts(long viewer, ChatPlan plan) {
        boolean story = plan.intent() == ChatPlan.Intent.STORY_DRAFT;
        String unavailable = story ? "故事集草稿暂不可用" : "印记搜索暂不可用";
        AgentSearch query = search.getIfAvailable();
        if (query == null) throw ModelClient.unavailable(unavailable);
        var posts = readQuery(() -> results.readablePosts(query.find(viewer, plan.criteria(), AgentResults.LIMIT),
                viewer, plan.criteria().mineOnly()), unavailable);
        if (posts.isEmpty()) {
            return new Result("没找到符合条件的印记。", plan.intent(), posts, List.of(), null, false);
        }
        StoryDraft draft = null;
        String reply = "找到了 " + posts.size() + " 条印记。";
        if (story) {
            if (plan.title().isEmpty()) throw ModelClient.unavailable(UNAVAILABLE);
            var draftPosts = posts.stream().map(post -> new DraftPost(post.id(), post.title())).toList();
            draft = new StoryDraft(plan.title(), plan.description(), "PRIVATE",
                    draftPosts.stream().map(DraftPost::id).toList(), draftPosts);
            reply = "已选出 " + draftPosts.size() + " 条印记，看看这个故事集草稿。";
        }
        return new Result(reply, plan.intent(), posts, List.of(), draft, false);
    }

    private Result similarUsers(long viewer, ChatPlan.Intent intent) {
        String unavailable = "同频推荐暂不可用";
        var lookup = recommendations.getIfAvailable();
        if (lookup == null) throw ModelClient.unavailable(unavailable);
        var users = readQuery(() -> results.activeMatches(lookup.find(viewer, AgentResults.LIMIT), viewer), unavailable);
        String reply = users.isEmpty() ? "暂时没有符合条件的同频用户。" : "找到了 " + users.size() + " 位同频用户。";
        return new Result(reply, intent, List.of(), users, null, false);
    }

    private static <T> T readQuery(Supplier<T> query, String unavailable) {
        try {
            return query.get();
        } catch (TransientDataAccessException | DataAccessResourceFailureException exception) {
            throw ModelClient.unavailable(unavailable);
        } catch (ApiException exception) {
            if (exception.status() != 503) throw exception;
            throw ModelClient.unavailable(unavailable);
        }
    }

    record Result(String reply, ChatPlan.Intent intent, List<AgentResults.Post> posts,
                  List<AgentResults.SimilarUser> similarUsers, StoryDraft storyDraft, boolean fallbackMode) {}
    record StoryDraft(String title, String description, String visibility, List<String> postIds, List<DraftPost> posts) {}
    record DraftPost(String id, String title) {}
}
