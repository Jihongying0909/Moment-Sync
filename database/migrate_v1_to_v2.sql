-- 供本地已运行过第一周 schema.sql 且希望保留原有测试数据的同学执行：
-- 先运行本脚本补齐原表新增列，再运行 database/schema.sql 与 database/seed.sql 即可。

USE moment_sync;

-- 新的 buddy_message 依赖 buddy_post，随下一步 schema.sql 建表。
ALTER TABLE `user` ADD COLUMN credential_version BIGINT NOT NULL DEFAULT 0 AFTER password_hash,
  ADD COLUMN bio VARCHAR(300) DEFAULT NULL AFTER avatar_url;
ALTER TABLE tag ADD COLUMN description VARCHAR(255) DEFAULT NULL AFTER name;

ALTER TABLE post
  ADD COLUMN event_date DATE DEFAULT NULL AFTER campus_location,
  ADD COLUMN circle_id BIGINT DEFAULT NULL AFTER event_date,
  ADD COLUMN circle_pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER circle_id,
  ADD COLUMN unlock_at DATETIME DEFAULT NULL AFTER circle_id,
  ADD COLUMN rating_avg DECIMAL(3, 2) NOT NULL DEFAULT 0.00 AFTER status,
  ADD COLUMN rating_count INT NOT NULL DEFAULT 0 AFTER rating_avg,
  ADD INDEX idx_post_circle_id (circle_id),
  ADD INDEX idx_post_event_date (event_date);

ALTER TABLE comment
  ADD COLUMN parent_id BIGINT DEFAULT NULL AFTER user_id,
  ADD INDEX idx_comment_parent_id (parent_id);

-- Run inside the selected V2 database. Safe to repeat. No existing rows are deleted.
CREATE TABLE IF NOT EXISTS media_asset (
  asset_key VARCHAR(80) PRIMARY KEY,
  owner_id BIGINT NOT NULL,
  media_type VARCHAR(20) NOT NULL,
  source_url VARCHAR(500) NOT NULL,
  purpose VARCHAR(20) NOT NULL DEFAULT 'GENERAL',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_asset_owner FOREIGN KEY (owner_id) REFERENCES `user`(id) ON DELETE CASCADE,
  INDEX idx_asset_owner (owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS capsule_notification (
  post_id BIGINT PRIMARY KEY,
  notified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_capsule_notification_post FOREIGN KEY (post_id) REFERENCES post(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
