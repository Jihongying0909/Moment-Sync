package com.momentsync.admin;

record AdminStatus(String id, String status) {
    AdminStatus(long id, String status) {
        this(Long.toString(id), status);
    }
}
