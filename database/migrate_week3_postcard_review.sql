-- MySQL 8。为已有第三周风物库补充明信片审核状态，可重复执行。
USE moment_sync;

DROP PROCEDURE IF EXISTS upgrade_week3_postcard_review;
DELIMITER $$
CREATE PROCEDURE upgrade_week3_postcard_review()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'scenery_postcard' AND column_name = 'status'
    ) THEN
        ALTER TABLE scenery_postcard
            ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'PENDING' AFTER visibility;
        -- 历史明信片视为已通过，避免升级后从公开风物墙消失。
        UPDATE scenery_postcard SET status = 'APPROVED';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'scenery_postcard'
          AND index_name = 'idx_scenery_postcard_status'
    ) THEN
        ALTER TABLE scenery_postcard ADD KEY idx_scenery_postcard_status (status, created_at);
    END IF;
END$$
DELIMITER ;

CALL upgrade_week3_postcard_review();
DROP PROCEDURE upgrade_week3_postcard_review;
