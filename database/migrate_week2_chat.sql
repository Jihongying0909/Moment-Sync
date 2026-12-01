-- Additive upgrade for an existing V2 database. Run once after migrate_week2_account.sql.
-- Existing members retain history. New invitations/rejoins capture their own boundary in the service.
ALTER TABLE chat_member ADD COLUMN joined_after_message_id BIGINT NOT NULL DEFAULT 0 AFTER last_read_message_id;
