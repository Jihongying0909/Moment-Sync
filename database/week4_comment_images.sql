-- 已有数据库执行一次；全新数据库使用 schema.sql。
ALTER TABLE comment ADD COLUMN image_urls TEXT NULL AFTER content;
