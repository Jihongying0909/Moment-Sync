-- Week 4 演示库，只读。先选定目标库。未初始化密码时最后一项应为 WAIT。
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;
SELECT 'INFO', DATABASE(), VERSION(), @@character_set_database, @@collation_database;

WITH checks AS (
  SELECT 'base_tables' AS item, COUNT(*) AS actual, 33 AS expected
  FROM information_schema.tables WHERE table_schema=DATABASE() AND engine='InnoDB' AND table_name<>'moment_image_bytes'
  UNION ALL SELECT 'foreign_keys', COUNT(*), 53 FROM information_schema.referential_constraints
    WHERE constraint_schema=DATABASE()
  UNION ALL SELECT 'non_utf8mb4', COUNT(*) + (@@character_set_database <> 'utf8mb4'), 0
    FROM information_schema.columns WHERE table_schema=DATABASE() AND character_set_name <> 'utf8mb4'
      AND NOT (table_name='moment_image_bytes' AND column_name='asset_key' AND character_set_name='ascii')
  UNION ALL SELECT 'upgraded_columns', COUNT(*), 7 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND (table_name,column_name) IN (
      ('user','credential_version'),('chat_member','joined_after_message_id'),
      ('friend_request','pending_low'),('friend_request','pending_high'),
      ('post','circle_pinned'),('post','scenery_spot_id'),('scenery_postcard','status'))
  UNION ALL SELECT 'comment_image_urls', COUNT(*), 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='comment' AND column_name='image_urls'
      AND data_type='text' AND is_nullable='YES' AND character_set_name='utf8mb4'
  UNION ALL SELECT 'spot_references', COUNT(*), 4 FROM information_schema.referential_constraints
    WHERE constraint_schema=DATABASE() AND referenced_table_name='scenery_spot'
    AND ((table_name IN ('post','scenery_stamp','scenery_postcard') AND delete_rule IN ('RESTRICT','NO ACTION'))
      OR (table_name='scenery_wish' AND delete_rule='CASCADE'))
  UNION ALL SELECT 'active_demo_accounts', COUNT(*), 3 FROM `user`
    WHERE status='ACTIVE' AND (id,username,role) IN
      ((1,'admin_demo','ADMIN'),(2,'student_a','USER'),(3,'student_b','USER'))
  UNION ALL SELECT 'mutual_friends', COUNT(*), 2 FROM friendship WHERE (user_id,friend_id) IN ((2,3),(3,2))
  UNION ALL SELECT 'seed_conversations', COUNT(*), 2 FROM chat_conversation WHERE (id,type) IN ((1,'DIRECT'),(2,'GROUP'))
  UNION ALL SELECT 'seed_members', COUNT(*), 4 FROM chat_member WHERE conversation_id IN (1,2) AND user_id IN (2,3)
  UNION ALL SELECT 'seed_messages', COUNT(*), 2 FROM chat_message WHERE (id,conversation_id,sender_id) IN ((1,1,2),(2,2,2))
  UNION ALL SELECT 'seed_notifications', COUNT(*), 2 FROM notification WHERE user_id=2 AND id IN (1,2)
  UNION ALL SELECT 'seed_posts', COUNT(*), 5 FROM post WHERE id BETWEEN 1 AND 5
  UNION ALL SELECT 'seed_comments', COUNT(*), 3 FROM comment WHERE id BETWEEN 1 AND 3
  UNION ALL SELECT 'bad_reply_parent', COUNT(*), 0 FROM comment c LEFT JOIN comment p ON p.id=c.parent_id
    WHERE c.parent_id IS NOT NULL AND (p.id IS NULL OR p.post_id<>c.post_id OR p.parent_id IS NOT NULL)
  UNION ALL SELECT 'seed_ratings', COUNT(*), 2 FROM post_rating WHERE id IN (1,2)
  UNION ALL SELECT 'rating_mismatches', COUNT(*), 0 FROM post p LEFT JOIN
    (SELECT post_id, COUNT(*) n, ROUND(AVG(score),2) avg_score FROM post_rating GROUP BY post_id) r ON r.post_id=p.id
    WHERE p.rating_count<>COALESCE(r.n,0) OR p.rating_avg<>COALESCE(r.avg_score,0)
  UNION ALL SELECT 'seed_reactions', COUNT(*), 4 FROM post_reaction WHERE id BETWEEN 1 AND 4
  UNION ALL SELECT 'seed_circles', COUNT(*), 4 FROM circle WHERE id BETWEEN 1 AND 4
  UNION ALL SELECT 'seed_buddy_signup', COUNT(*), 1 FROM buddy_signup s JOIN buddy_post b ON b.id=s.buddy_id
    WHERE b.id=1 AND b.user_id=2 AND s.user_id=3
  UNION ALL SELECT 'seed_story_posts', COUNT(*), 3 FROM story_post WHERE story_id=1 AND post_id IN (1,2,3)
  UNION ALL SELECT 'seed_capsule', COUNT(*), 1 FROM post WHERE id=5 AND unlock_at IS NOT NULL
  UNION ALL SELECT 'spots', COUNT(*), 32 FROM scenery_spot
  UNION ALL SELECT 'yuehai', COUNT(*), 18 FROM scenery_spot WHERE campus='YUEHAI' AND code REGEXP '^SZU-YH-(0[1-9]|1[0-8])$'
  UNION ALL SELECT 'lihu', COUNT(*), 14 FROM scenery_spot WHERE campus='LIHU' AND code REGEXP '^SZU-LH-(0[1-9]|1[0-4])$'
  UNION ALL SELECT 'cover_paths', COUNT(*), 32 FROM scenery_spot
    WHERE CAST(cover_url AS BINARY)=CAST(CONCAT('/uploads/scenery/',LOWER(code),'.webp') AS BINARY)
  UNION ALL SELECT 'orphan_stamp', COUNT(*), 0 FROM scenery_stamp st
    LEFT JOIN scenery_spot s ON s.id=st.spot_id LEFT JOIN `user` u ON u.id=st.user_id
    WHERE s.id IS NULL OR u.id IS NULL
  UNION ALL SELECT 'orphan_wish', COUNT(*), 0 FROM scenery_wish w
    LEFT JOIN scenery_spot s ON s.id=w.spot_id LEFT JOIN `user` u ON u.id=w.user_id
    WHERE s.id IS NULL OR u.id IS NULL
  UNION ALL SELECT 'orphan_postcard', COUNT(*), 0 FROM scenery_postcard c
    LEFT JOIN scenery_spot s ON s.id=c.spot_id LEFT JOIN `user` u ON u.id=c.user_id
    WHERE s.id IS NULL OR u.id IS NULL
  UNION ALL SELECT 'orphan_spot_post', COUNT(*), 0 FROM post p LEFT JOIN scenery_spot s ON s.id=p.scenery_spot_id
    WHERE p.scenery_spot_id IS NOT NULL AND s.id IS NULL
)
SELECT IF(actual=expected,'PASS','FAIL') result, item, actual, expected FROM checks;

-- 与 ChatRepository.unreadCount 一致。联调会改变未读数，仅报告当前值。
SELECT 'INFO', u.username,
  (SELECT COUNT(*) FROM notification WHERE user_id=u.id AND is_read=0) AS notification_unread,
  (SELECT COUNT(*) FROM chat_member m JOIN chat_message msg ON msg.conversation_id=m.conversation_id
    WHERE m.user_id=u.id AND msg.sender_id<>u.id
      AND msg.id>GREATEST(m.last_read_message_id,m.joined_after_message_id)) AS chat_unread
FROM `user` u WHERE u.id IN (2,3) ORDER BY u.id;
SELECT IF(COUNT(*)=3,'PASS','WAIT'), 'bcrypt_accounts', COUNT(*), 3 FROM `user`
  WHERE id IN (1,2,3) AND LENGTH(password_hash)=60 AND LEFT(password_hash,4) IN ('$2a$','$2b$','$2y$');
COMMIT;
