package com.momentsync.admin;

import java.util.Objects;

import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import com.momentsync.web.PageResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AdminTopics {
    private final AdminTopicRepository topics;
    private final AdminAudit audit;

    AdminTopics(AdminTopicRepository topics, AdminAudit audit) {
        this.topics = topics;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    PageResult<AdminTopicRepository.Row> list(String keyword, String status, PageRequest page) {
        return topics.list(keyword, status, page);
    }

    @Transactional(readOnly = true)
    AdminTopicRepository.Detail detail(long id) {
        return topics.detail(id);
    }

    @Transactional
    AdminTopicRepository.Row create(AdminTopicInput input, long admin) {
        long id;
        try {
            id = topics.insert(input);
        } catch (DuplicateKeyException exception) {
            throw nameTaken();
        }
        audit.record(admin, "TOPIC_CREATE", "TOPIC", id, "创建话题");
        return topics.find(id);
    }

    @Transactional
    AdminTopicRepository.Row edit(long id, AdminTopicInput input, long admin) {
        var previous = lock(id);
        if (!previous.name().equals(input.name()) || !Objects.equals(previous.description(), input.description())) {
            try {
                topics.edit(id, input);
            } catch (DuplicateKeyException exception) {
                throw nameTaken();
            }
            audit.record(admin, "TOPIC_UPDATE", "TOPIC", id, "修改话题");
        }
        return topics.find(id);
    }

    @Transactional
    AdminStatus updateStatus(long id, String status, long admin) {
        String previous = lock(id).status();
        if (!previous.equals(status)) {
            topics.updateStatus(id, status);
            audit.record(admin, "TOPIC_STATUS", "TOPIC", id, previous + " → " + status);
        }
        return new AdminStatus(id, status);
    }

    private AdminTopicRepository.State lock(long id) {
        return topics.lock(id).orElseThrow(() -> new ApiException(404, 40401, "话题不存在"));
    }

    private static ApiException nameTaken() {
        return new ApiException(409, 40901, "话题名称已存在");
    }
}
