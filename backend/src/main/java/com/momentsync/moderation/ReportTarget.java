package com.momentsync.moderation;

import com.momentsync.web.ApiException;

enum ReportTarget {
    POST, COMMENT;

    static ReportTarget parse(String value) {
        try {
            return valueOf(value);
        } catch (IllegalArgumentException exception) {
            throw ApiException.invalid("举报对象须为 POST 或 COMMENT");
        }
    }
}
