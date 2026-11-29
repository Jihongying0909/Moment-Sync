-- Apply once to an existing V2 database before starting the account backend.
USE moment_sync;
ALTER TABLE `user` ADD COLUMN credential_version BIGINT NOT NULL DEFAULT 0 AFTER password_hash;
