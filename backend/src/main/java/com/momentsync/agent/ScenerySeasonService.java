package com.momentsync.agent;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.fasterxml.jackson.databind.JsonNode;
import com.momentsync.agent.SceneryAgentRepository.Spot;
import com.momentsync.web.ApiException;
import com.momentsync.web.RequestValues;
import org.springframework.stereotype.Service;

@Service
class ScenerySeasonService {
    private static final String UNAVAILABLE = "校园风物助手暂不可用";
    private static final String PROMPT = """
            你是深圳大学校园风物向导。只输出一个 JSON 对象，不使用 Markdown。
            从候选点位中选 1 到 3 个适合目标校区和月份的点位。
            spotIds 只能使用候选里的字符串 ID，不能编造、重复或超出候选。
            reply 用一两句手帐风格的中文推荐语。
            格式：{"spotIds":["3","10"],"reply":"..."}
            """;

    private final SceneryAgentRepository spots;
    private final AgentModelGateway model;

    ScenerySeasonService(SceneryAgentRepository spots, AgentModelGateway model) {
        this.spots = spots;
        this.model = model;
    }

    SeasonResult recommend(JsonNode body) {
        SeasonInput input = SeasonInput.from(body);
        List<Spot> candidates = candidates(input.campus(), input.month());
        try {
            JsonNode output = model.completeFast(PROMPT, Map.of(
                    "campus", input.campus(), "month", input.month(), "question", input.question(),
                    "candidates", candidates.stream().map(ScenerySeasonService::modelSpot).toList()), UNAVAILABLE);
            Selection selection = readSeason(output, candidates);
            if (selection != null) {
                List<String> ids = selection.spots().stream().map(SpotView::id).toList();
                return new SeasonResult(selection.reply(), ids, selection.spots(), "LLM");
            }
        } catch (ApiException error) {
            if (error.status() != 503) throw error;
        }
        return fallback(candidates.stream().limit(3).toList());
    }

    List<SpotView> findSpots(String campus, int month, int limit) {
        int safeMonth = (month >= 1 && month <= 12) ? month : com.momentsync.post.PostVisibility.now().getMonthValue();
        int safeLimit = Math.max(1, Math.min(6, limit));
        String normalized = campus == null ? "" : campus.strip().toUpperCase(Locale.ROOT);
        List<Spot> pool;
        if ("YUEHAI".equals(normalized) || "LIHU".equals(normalized)) {
            pool = candidates(normalized, safeMonth);
        } else {
            List<Spot> all = spots.all();
            List<Spot> inSeason = new ArrayList<>();
            Set<String> chosen = new HashSet<>();
            for (Spot spot : all) {
                if (spot.bloomMonths().contains(safeMonth) && chosen.add(spot.id())) {
                    inSeason.add(spot);
                }
            }
            if (inSeason.size() < safeLimit) {
                for (Spot spot : all) {
                    if (spot.bloomMonths().size() == 12 && chosen.add(spot.id())) {
                        inSeason.add(spot);
                    }
                }
            }
            pool = inSeason;
        }
        return pool.stream().limit(safeLimit).map(SpotView::of).toList();
    }

    private List<Spot> candidates(String campus, int month) {
        List<Spot> sameCampus = spots.all().stream().filter(spot -> spot.campus().equals(campus)).toList();
        List<Spot> candidates = new ArrayList<>();
        Set<String> chosen = new HashSet<>();
        for (Spot spot : sameCampus) {
            if (spot.bloomMonths().contains(month) && chosen.add(spot.id())) candidates.add(spot);
        }
        if (candidates.size() < 3) {
            for (Spot spot : sameCampus) {
                if (spot.bloomMonths().size() == 12 && chosen.add(spot.id())) candidates.add(spot);
            }
        }
        return List.copyOf(candidates);
    }

    private static Selection readSeason(JsonNode output, List<Spot> candidates) {
        if (output == null || !output.isObject()) return null;
        JsonNode ids = output.path("spotIds");
        if (!ids.isArray() || ids.isEmpty() || ids.size() > 3) return null;

        List<String> selectedIds = new ArrayList<>(ids.size());
        Set<String> seen = new HashSet<>();
        for (JsonNode id : ids) {
            String text = id.isTextual() ? id.textValue() : (id.isIntegralNumber() ? id.asText() : null);
            if (text == null || !seen.add(text)) return null;
            selectedIds.add(text);
        }

        List<SpotView> selected = new ArrayList<>(selectedIds.size());
        for (String id : selectedIds) {
            Spot match = candidates.stream().filter(spot -> spot.id().equals(id)).findFirst().orElse(null);
            if (match == null) return null;
            selected.add(SpotView.of(match));
        }

        String reply = output.path("reply").isTextual() ? output.path("reply").textValue().strip() : "";
        if (reply.isEmpty() || reply.codePointCount(0, reply.length()) > 500) return null;
        return new Selection(reply, List.copyOf(selected));
    }

    private static Map<String, Object> modelSpot(Spot spot) {
        return Map.of("id", spot.id(), "name", spot.name(), "campus", spot.campus(),
                "photoTip", spot.photoTip(), "bloomMonths", spot.bloomMonths());
    }

    private static SeasonResult fallback(List<Spot> candidates) {
        if (candidates.isEmpty()) {
            return new SeasonResult("本月该校区暂无当季风物，换个校区或月份看看。",
                    List.of(), List.of(), "FALLBACK");
        }
        List<SpotView> views = candidates.stream().map(SpotView::of).toList();
        String names = views.stream().map(SpotView::name).collect(Collectors.joining("、"));
        return new SeasonResult("为你挑出 " + views.size() + " 个校园风物：" + names + "。",
                views.stream().map(SpotView::id).toList(), views, "FALLBACK");
    }

    record SeasonInput(String campus, int month, String question) {
        static SeasonInput from(JsonNode body) {
            if (!body.isObject()) throw ApiException.invalid("请求体须为 JSON 对象");
            String campus = RequestValues.text(body, "campus", 16, true).toUpperCase(Locale.ROOT);
            if (!campus.equals("YUEHAI") && !campus.equals("LIHU")) {
                throw ApiException.invalid("campus 须为 YUEHAI 或 LIHU");
            }
            JsonNode month = body.path("month");
            if (!month.isIntegralNumber() || !month.canConvertToInt()) {
                throw ApiException.invalid("month 须为 1 到 12 的整数");
            }
            int value = month.intValue();
            if (value < 1 || value > 12) throw ApiException.invalid("month 须为 1 到 12 的整数");
            return new SeasonInput(campus, value, RequestValues.text(body, "question", 500, false));
        }
    }

    record SeasonResult(String reply, List<String> spotIds, List<SpotView> spots, String source) {
    }

    record SpotView(String id, String code, String name, String campus, String locationHint, String category,
                    List<Integer> bloomMonths, String stampLabel, double mapX, double mapY, String coverUrl,
                    String description, String photoTip) {
        static SpotView of(Spot spot) {
            return new SpotView(spot.id(), spot.code(), spot.name(), spot.campus(), spot.locationHint(),
                    spot.category(), spot.bloomMonths(), spot.stampLabel(), spot.mapX(), spot.mapY(),
                    spot.coverUrl(), spot.description(), spot.photoTip());
        }
    }

    private record Selection(String reply, List<SpotView> spots) {
    }
}
