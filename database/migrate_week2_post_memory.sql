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

-- Earlier V2 deployments did not have circle_pinned. Inspect before additive DDL.
SET @moment_pin_ddl = IF((SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='post' AND column_name='circle_pinned')=0,
  'ALTER TABLE post ADD COLUMN circle_pinned TINYINT(1) NOT NULL DEFAULT 0 AFTER circle_id', 'SELECT 1');
PREPARE moment_pin_stmt FROM @moment_pin_ddl;
EXECUTE moment_pin_stmt;
DEALLOCATE PREPARE moment_pin_stmt;

-- The V1 upgrade adds circle_id before circle exists. Complete its FK after schema.sql.
SET @moment_circle_fk_ddl = IF((SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='post' AND constraint_name='fk_post_circle')=0,
  'ALTER TABLE post ADD CONSTRAINT fk_post_circle FOREIGN KEY(circle_id) REFERENCES circle(id)', 'SELECT 1');
PREPARE moment_circle_fk_stmt FROM @moment_circle_fk_ddl;
EXECUTE moment_circle_fk_stmt;
DEALLOCATE PREPARE moment_circle_fk_stmt;
