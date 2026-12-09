-- MySQL 8。连接到已建好第三周风物表的数据库后执行，可重复运行。
SET SESSION FOREIGN_KEY_CHECKS = 1;

-- 若有孤立引用，ALTER 会报错。核对下表的历史数据后可重新执行。
SELECT 'post' AS child_table, COUNT(*) AS orphan_count FROM post c
LEFT JOIN scenery_spot s ON s.id=c.scenery_spot_id WHERE c.scenery_spot_id IS NOT NULL AND s.id IS NULL
UNION ALL SELECT 'scenery_postcard',COUNT(*) FROM scenery_postcard c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL
UNION ALL SELECT 'scenery_stamp',COUNT(*) FROM scenery_stamp c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL
UNION ALL SELECT 'scenery_wish',COUNT(*) FROM scenery_wish c LEFT JOIN scenery_spot s ON s.id=c.spot_id WHERE s.id IS NULL;

DROP PROCEDURE IF EXISTS add_week3_spot_reference;
DELIMITER $$
CREATE PROCEDURE add_week3_spot_reference(
    IN child_table VARCHAR(64), IN child_column VARCHAR(64),
    IN fk_name VARCHAR(64), IN delete_action VARCHAR(8)
)
SQL SECURITY INVOKER
BEGIN
    DECLARE existing_count INT;
    DECLARE matching_count INT;
    DECLARE reason VARCHAR(128);

    SELECT COUNT(*), COUNT(CASE WHEN k.referenced_table_schema = DATABASE()
        AND k.referenced_table_name = 'scenery_spot' AND k.referenced_column_name = 'id'
        AND (r.delete_rule = delete_action OR (r.delete_rule = 'NO ACTION' AND delete_action = 'RESTRICT'))
        AND NOT EXISTS (
            SELECT 1 FROM information_schema.key_column_usage other_col
            WHERE other_col.constraint_schema = k.constraint_schema AND other_col.table_name = k.table_name
              AND other_col.constraint_name = k.constraint_name AND other_col.ordinal_position > 1
        ) THEN 1 END)
    INTO existing_count, matching_count
    FROM information_schema.key_column_usage k
    JOIN information_schema.referential_constraints r
      ON r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name
     AND r.table_name = k.table_name
    WHERE k.table_schema = DATABASE() AND k.table_name = child_table AND k.column_name = child_column;

    IF existing_count = 0 THEN
        SET @spot_ddl = CONCAT('ALTER TABLE `', child_table, '` ADD CONSTRAINT `', fk_name,
            '` FOREIGN KEY (`', child_column, '`) REFERENCES scenery_spot(id) ON DELETE ', delete_action);
        PREPARE add_fk FROM @spot_ddl;
        EXECUTE add_fk;
        DEALLOCATE PREPARE add_fk;
    ELSEIF matching_count <> existing_count THEN
        SET reason = CONCAT('Conflicting foreign key on ', child_table, '.', child_column);
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = reason;
    END IF;
END$$
DELIMITER ;

CALL add_week3_spot_reference('scenery_postcard', 'spot_id', 'fk_scenery_postcard_spot', 'RESTRICT');
CALL add_week3_spot_reference('scenery_stamp', 'spot_id', 'fk_scenery_stamp_spot', 'RESTRICT');
CALL add_week3_spot_reference('post', 'scenery_spot_id', 'fk_post_scenery_spot', 'RESTRICT');
CALL add_week3_spot_reference('scenery_wish', 'spot_id', 'fk_scenery_wish_spot', 'CASCADE');
DROP PROCEDURE add_week3_spot_reference;
