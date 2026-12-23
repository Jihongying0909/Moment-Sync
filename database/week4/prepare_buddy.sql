-- 仅供双机报名演示。保留原招募与所有报名，优先复用尚未有人报名的未来场次。
START TRANSACTION;
SET @owner_id = NULL, @guest_id = NULL, @buddy_id = NULL;
-- 同一发起人的准备操作串行，避免两次同时执行创建两条招募。
SELECT id INTO @owner_id FROM `user`
WHERE id=2 AND username='student_a' AND role='USER' AND status='ACTIVE' FOR UPDATE;
SELECT id INTO @guest_id FROM `user`
WHERE id=3 AND username='student_b' AND role='USER' AND status='ACTIVE' FOR UPDATE;

SET @title = '图书馆结伴自习（双机演示）';
SELECT b.id INTO @buddy_id FROM buddy_post b
WHERE b.user_id=@owner_id AND @guest_id IS NOT NULL AND b.title=@title
  AND b.status='OPEN' AND b.max_members=4 AND b.event_time>NOW()
  AND NOT EXISTS (SELECT 1 FROM buddy_signup s WHERE s.buddy_id=b.id AND s.status='JOINED')
ORDER BY b.id DESC LIMIT 1;

INSERT INTO buddy_post (user_id,category,title,description,campus_location,event_time,max_members)
SELECT @owner_id,'STUDY',@title,'图书馆三楼集合，一起复习。','图书馆',
       TIMESTAMP(CURRENT_DATE + INTERVAL 7 DAY, '14:00:00'),4
WHERE @owner_id IS NOT NULL AND @guest_id IS NOT NULL AND @buddy_id IS NULL;
SET @buddy_id = IF(ROW_COUNT()=1, LAST_INSERT_ID(), @buddy_id);
COMMIT;
SELECT 'READY', id, title, event_time FROM buddy_post WHERE id=@buddy_id;
