package com.momentsync.moderation;

import com.momentsync.web.ApiException;

enum ReportAction {
    REJECT(null, "REJECTED", "你的举报已被驳回。"),
    OFFLINE(ReportTarget.POST, "RESOLVED", "你的举报已处理，相关印记已下架。"),
    REMOVE_POST(ReportTarget.POST, "RESOLVED", "你的举报已处理，相关印记已移出圈子。"),
    DELETE_COMMENT(ReportTarget.COMMENT, "RESOLVED", "你的举报已处理，相关评论已删除。");

    final ReportTarget target;
    final String status;
    final String notification;

    ReportAction(ReportTarget target, String status, String notification) {
        this.target = target;
        this.status = status;
        this.notification = notification;
    }

    static ReportAction parse(String value) {
        try {
            return valueOf(value);
        } catch (IllegalArgumentException exception) {
            throw ApiException.invalid("举报处理动作无效");
        }
    }
}
