package com.momentsync.web;

import java.util.function.Supplier;

import org.springframework.dao.DataAccessException;

public final class DatabaseReads {
    private DatabaseReads() {
    }

    public static <T> T read(Supplier<T> query) {
        try {
            return query.get();
        } catch (DataAccessException error) {
            throw new ApiException(503, 50301, "数据库暂不可用");
        }
    }
}
