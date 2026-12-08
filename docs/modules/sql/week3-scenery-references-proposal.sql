-- MySQL 8，提供给数据库维护者评审。由连接选择数据库，本文件不改种子数据。
-- 先核对下列结果。已有孤立引用时先确认归属并修复，不自动删数据。
SELECT 'post' AS child_table, COUNT(*) AS orphan_count FROM post c
LEFT JOIN scenery_spot s ON s.id=c.scenery_spot_id WHERE c.scenery_spot_id IS NOT NULL AND s.id IS NULL
UNION ALL SELECT 'scenery_postcard',COUNT(*) FROM scenery_postcard c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL
UNION ALL SELECT 'scenery_stamp',COUNT(*) FROM scenery_stamp c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL
UNION ALL SELECT 'scenery_wish',COUNT(*) FROM scenery_wish c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL;

-- 一次性 DDL。保持外键检查开启，每条 ALTER 单独提交；中断时核对现有约束，只执行尚缺的项。
SET SESSION FOREIGN_KEY_CHECKS = 1;
ALTER TABLE scenery_postcard ADD CONSTRAINT fk_scenery_postcard_spot FOREIGN KEY (spot_id) REFERENCES scenery_spot(id) ON DELETE RESTRICT;
ALTER TABLE scenery_stamp ADD CONSTRAINT fk_scenery_stamp_spot FOREIGN KEY (spot_id) REFERENCES scenery_spot(id) ON DELETE RESTRICT;
ALTER TABLE post ADD CONSTRAINT fk_post_scenery_spot FOREIGN KEY (scenery_spot_id) REFERENCES scenery_spot(id) ON DELETE RESTRICT;
ALTER TABLE scenery_wish ADD CONSTRAINT fk_scenery_wish_spot FOREIGN KEY (spot_id) REFERENCES scenery_spot(id) ON DELETE CASCADE;
