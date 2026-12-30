-- 在已选定的业务库中执行。为已有库幂等补齐结伴打卡挑战列与 buddy_checkin 表。
SET @buddy_cover_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'cover_url'),
    'SELECT 1 AS cover_url_exists',
    'ALTER TABLE buddy_post ADD COLUMN cover_url VARCHAR(500) DEFAULT NULL AFTER description'
);
PREPARE buddy_cover_stmt FROM @buddy_cover_ddl;
EXECUTE buddy_cover_stmt;
DEALLOCATE PREPARE buddy_cover_stmt;

SET @buddy_days_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'target_days'),
    'SELECT 1 AS target_days_exists',
    'ALTER TABLE buddy_post ADD COLUMN target_days INT NOT NULL DEFAULT 7 AFTER max_members'
);
PREPARE buddy_days_stmt FROM @buddy_days_ddl;
EXECUTE buddy_days_stmt;
DEALLOCATE PREPARE buddy_days_stmt;

SET @buddy_mins_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'daily_minutes'),
    'SELECT 1 AS daily_minutes_exists',
    'ALTER TABLE buddy_post ADD COLUMN daily_minutes INT NOT NULL DEFAULT 45 AFTER target_days'
);
PREPARE buddy_mins_stmt FROM @buddy_mins_ddl;
EXECUTE buddy_mins_stmt;
DEALLOCATE PREPARE buddy_mins_stmt;

CREATE TABLE IF NOT EXISTS buddy_checkin (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  buddy_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  checkin_date DATE NOT NULL,
  content VARCHAR(300) NOT NULL,
  image_url VARCHAR(500) DEFAULT NULL,
  focus_minutes INT NOT NULL DEFAULT 25,
  post_id BIGINT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bchk_buddy FOREIGN KEY (buddy_id) REFERENCES buddy_post(id) ON DELETE CASCADE,
  CONSTRAINT fk_bchk_user FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
  INDEX idx_bchk_buddy_date (buddy_id, checkin_date, id),
  INDEX idx_bchk_user_date (user_id, checkin_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
