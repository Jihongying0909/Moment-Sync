package com.momentsync.moderation;

import com.momentsync.admin.AdminAudit;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class SensitiveWords {
    private final SensitiveWordRepository words;
    private final AdminAudit audit;
    private final ApplicationEventPublisher events;

    SensitiveWords(SensitiveWordRepository words, AdminAudit audit, ApplicationEventPublisher events) {
        this.words = words;
        this.audit = audit;
        this.events = events;
    }

    @Transactional(readOnly = true)
    PageResult<SensitiveWordRepository.Word> list(PageRequest page) {
        return words.list(page);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    SensitiveWordRepository.Word add(String word, long admin) {
        if (DatabaseContentPolicy.normalize(word).isEmpty()) throw ApiException.invalid("敏感词不能为空");
        var existing = words.lockByWord(word);
        long id;
        if (existing.isPresent()) {
            var state = existing.get();
            if ("ACTIVE".equals(state.status())) throw duplicate();
            id = state.id();
            words.updateStatus(id, "ACTIVE");
        } else {
            try {
                id = words.insert(word, admin);
            } catch (DuplicateKeyException exception) {
                throw duplicate();
            }
        }
        audit.record(admin, "SENSITIVE_WORD_CREATE", "SENSITIVE_WORD", id,
                existing.isPresent() ? "恢复词条" : "新增词条");
        events.publishEvent(new Changed());
        return words.find(id);
    }

    @Transactional
    Disabled disable(long id, long admin) {
        var previous = words.lockById(id).orElseThrow(() -> new ApiException(404, 40401, "敏感词不存在"));
        if (!"DISABLED".equals(previous.status())) {
            words.updateStatus(id, "DISABLED");
            audit.record(admin, "SENSITIVE_WORD_DELETE", "SENSITIVE_WORD", id, "停用词条");
            events.publishEvent(new Changed());
        }
        return new Disabled(Long.toString(id), "DISABLED");
    }

    private static ApiException duplicate() {
        return new ApiException(409, 40901, "敏感词已存在");
    }

    record Changed() {}
    record Disabled(String id, String status) {}
}
