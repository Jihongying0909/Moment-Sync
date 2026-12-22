-- 在已选定的业务库中执行。全新库已有该列，重复执行不更改原评论或图片。
SET @comment_images_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'comment' AND column_name = 'image_urls'),
    'SELECT 1 AS image_urls_already_exists',
    'ALTER TABLE comment ADD COLUMN image_urls TEXT NULL AFTER content'
);
PREPARE comment_images_stmt FROM @comment_images_ddl;
EXECUTE comment_images_stmt;
DEALLOCATE PREPARE comment_images_stmt;
