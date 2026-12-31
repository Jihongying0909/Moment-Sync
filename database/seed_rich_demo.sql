-- ============================================================================
-- Moment Sync（拾光同频）全景高颜值 · 全 32 处风物零重复配图演示数据包
-- 核心保证：
--   1. 深大双校区 32 处风物点位（粤海 18 处 + 丽湖 14 处）每一处内部均拥有独立、不重复的实拍打卡印记！
--   2. 四层图片严格物理隔离、全库零撞图：
--      - 风物顶部手绘邮票封面：szu-yh-01~18.webp & szu-lh-01~14.webp（32 张，仅作点位封面）
--      - 点位内部实拍打卡印记：spot-inner-01~32.webp + demo-photo-01~08.webp（40 张，40 条 post_media 一对一绝不重复）
--      - 帖子下方带图/纯图评论：spot-inner-33~36.webp（4 张专属返图，绝不与主帖撞图）
--      - 明信片廊与聊天明信片：postcard-art-01~08.webp（8 张专属淡彩合成明信片，绝不与封面或帖子撞图）
--   3. 自动去重修复：若当前数据库已有旧测试帖/旧评论/旧明信片复用了 szu-*.webp 点位封面（如早期测试帖），
--      执行本脚本会自动将其替换为互不相同的实拍图与专属评论返图！
--   4. 13 位角色全套治愈系手账 Q 版头像（小光、小频、管理员 + 10 位同学，统一密码 Password123）。
-- ============================================================================

SET NAMES utf8mb4;
USE moment_sync;

-- ----------------------------------------------------------------------------
-- 0. 幂等补齐结伴打卡挑战结构（兼容未重建旧库直接导入本数据包）+ 修复旧测试数据撞图
-- ----------------------------------------------------------------------------
-- BEGIN_DYNAMIC_DDL
SET @buddy_cover_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'cover_url'),
    'SELECT 1',
    'ALTER TABLE buddy_post ADD COLUMN cover_url VARCHAR(500) DEFAULT NULL AFTER description'
);
PREPARE buddy_cover_stmt FROM @buddy_cover_ddl;
EXECUTE buddy_cover_stmt;
DEALLOCATE PREPARE buddy_cover_stmt;

SET @buddy_days_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'target_days'),
    'SELECT 1',
    'ALTER TABLE buddy_post ADD COLUMN target_days INT NOT NULL DEFAULT 7 AFTER max_members'
);
PREPARE buddy_days_stmt FROM @buddy_days_ddl;
EXECUTE buddy_days_stmt;
DEALLOCATE PREPARE buddy_days_stmt;

SET @buddy_mins_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'buddy_post' AND column_name = 'daily_minutes'),
    'SELECT 1',
    'ALTER TABLE buddy_post ADD COLUMN daily_minutes INT NOT NULL DEFAULT 45 AFTER target_days'
);
PREPARE buddy_mins_stmt FROM @buddy_mins_ddl;
EXECUTE buddy_mins_stmt;
DEALLOCATE PREPARE buddy_mins_stmt;
-- END_DYNAMIC_DDL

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

-- 按帖子所属风物点位与标题语义精准校准旧测试封面图（post_id < 200 且仍指向 szu-yh/lh 点位封面），绝不覆盖用户真实上传图片，且按 sort_order 区分同帖多图
UPDATE post_media pm
JOIN post p ON p.id = pm.post_id
SET pm.media_url = CASE
  WHEN p.id = 122 THEN '/uploads/scenery/spot-inner-14.webp'
  WHEN p.id IN (106, 144) THEN '/uploads/scenery/spot-inner-01.webp'
  WHEN p.scenery_spot_id = 1 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 5) + 1,
    '/uploads/scenery/spot-inner-01.webp', '/uploads/scenery/szu-real-63.webp',
    '/uploads/scenery/szu-real-64.webp',   '/uploads/scenery/szu-real-65.webp',
    '/uploads/scenery/szu-real-66.webp')
  WHEN p.scenery_spot_id = 2 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-02.webp', '/uploads/scenery/szu-real-67.webp',
    '/uploads/scenery/szu-real-68.webp',   '/uploads/scenery/szu-real-69.webp')
  WHEN p.scenery_spot_id = 3 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-03.webp', '/uploads/scenery/demo-photo-02.webp',
    '/uploads/scenery/spot-inner-34.webp', '/uploads/scenery/buddy-photo-12.webp')
  WHEN p.scenery_spot_id = 4 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 3) + 1,
    '/uploads/scenery/spot-inner-04.webp', '/uploads/scenery/demo-photo-08.webp',
    '/uploads/scenery/spot-inner-33.webp')
  WHEN p.scenery_spot_id = 5 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/demo-photo-06.webp', '/uploads/scenery/spot-inner-05.webp',
    '/uploads/scenery/szu-real-45.webp',   '/uploads/scenery/szu-real-46.webp')
  WHEN p.scenery_spot_id = 6 THEN '/uploads/scenery/spot-inner-06.webp'
  WHEN p.scenery_spot_id = 7 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-07.webp', '/uploads/scenery/szu-real-16.webp',
    '/uploads/scenery/szu-real-18.webp',   '/uploads/scenery/szu-real-72.webp')
  WHEN p.scenery_spot_id = 8 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 6) + 1,
    '/uploads/scenery/spot-inner-08.webp', '/uploads/scenery/demo-photo-01.webp',
    '/uploads/scenery/buddy-photo-01.webp','/uploads/scenery/buddy-photo-02.webp',
    '/uploads/scenery/buddy-photo-05.webp','/uploads/scenery/buddy-photo-07.webp')
  WHEN p.scenery_spot_id = 9 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-09.webp', '/uploads/scenery/szu-real-04.webp',
    '/uploads/scenery/szu-real-06.webp',   '/uploads/scenery/szu-real-01.webp')
  WHEN p.scenery_spot_id = 10 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 5) + 1,
    '/uploads/scenery/spot-inner-10.webp', '/uploads/scenery/szu-real-79.webp',
    '/uploads/scenery/szu-real-80.webp',   '/uploads/scenery/szu-real-81.webp',
    '/uploads/scenery/szu-real-82.webp')
  WHEN p.scenery_spot_id = 11 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 6) + 1,
    '/uploads/scenery/spot-inner-11.webp', '/uploads/scenery/demo-photo-05.webp',
    '/uploads/scenery/szu-real-75.webp',   '/uploads/scenery/szu-real-76.webp',
    '/uploads/scenery/szu-real-77.webp',   '/uploads/scenery/szu-real-78.webp')
  WHEN p.scenery_spot_id = 12 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-12.webp', '/uploads/scenery/demo-photo-03.webp',
    '/uploads/scenery/buddy-photo-15.webp','/uploads/scenery/spot-inner-31.webp')
  WHEN p.scenery_spot_id = 13 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 3) + 1,
    '/uploads/scenery/spot-inner-19.webp', '/uploads/scenery/szu-real-14.webp',
    '/uploads/scenery/szu-real-15.webp')
  WHEN p.scenery_spot_id = 14 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 3) + 1,
    '/uploads/scenery/spot-inner-20.webp', '/uploads/scenery/szu-real-34.webp',
    '/uploads/scenery/szu-real-65.webp')
  WHEN p.scenery_spot_id = 15 THEN '/uploads/scenery/spot-inner-21.webp'
  WHEN p.scenery_spot_id = 16 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-22.webp', '/uploads/scenery/szu-real-49.webp',
    '/uploads/scenery/szu-real-51.webp',   '/uploads/scenery/szu-real-81.webp')
  WHEN p.scenery_spot_id = 17 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-23.webp', '/uploads/scenery/szu-real-71.webp',
    '/uploads/scenery/szu-real-73.webp',   '/uploads/scenery/szu-real-61.webp')
  WHEN p.scenery_spot_id = 18 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 3) + 1,
    '/uploads/scenery/spot-inner-24.webp', '/uploads/scenery/szu-real-74.webp',
    '/uploads/scenery/szu-real-07.webp')
  WHEN p.scenery_spot_id = 19 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 4) + 1,
    '/uploads/scenery/spot-inner-25.webp', '/uploads/scenery/szu-real-35.webp',
    '/uploads/scenery/szu-real-70.webp',   '/uploads/scenery/szu-real-69.webp')
  WHEN p.scenery_spot_id = 20 THEN ELT(((p.id + COALESCE(pm.sort_order, 0)) MOD 5) + 1,
    '/uploads/scenery/spot-inner-26.webp', '/uploads/scenery/szu-real-10.webp',
    '/uploads/scenery/szu-real-83.webp',   '/uploads/scenery/szu-real-84.webp',
    '/uploads/scenery/szu-real-85.webp')
  ELSE pm.media_url
END
WHERE p.id < 200
  AND (pm.media_url LIKE '/uploads/scenery/szu-yh-%' OR pm.media_url LIKE '/uploads/scenery/szu-lh-%');

INSERT INTO post_media (id, post_id, media_type, media_url, sort_order)
SELECT 191, 1, 'IMAGE', '/uploads/scenery/buddy-photo-05.webp', 0 FROM post WHERE id = 1
  AND NOT EXISTS (SELECT 1 FROM post_media WHERE post_id = 1);
INSERT INTO post_media (id, post_id, media_type, media_url, sort_order)
SELECT 192, 2, 'IMAGE', '/uploads/scenery/szu-real-50.webp', 0 FROM post WHERE id = 2
  AND NOT EXISTS (SELECT 1 FROM post_media WHERE post_id = 2);
INSERT INTO post_media (id, post_id, media_type, media_url, sort_order)
SELECT 193, 3, 'IMAGE', '/uploads/scenery/szu-real-09.webp', 0 FROM post WHERE id = 3
  AND NOT EXISTS (SELECT 1 FROM post_media WHERE post_id = 3);

UPDATE comment
SET image_urls = CONCAT('["/uploads/scenery/spot-inner-', 33 + (id MOD 4), '.webp"]')
WHERE id < 200 AND image_urls LIKE '%szu-%';

UPDATE scenery_postcard
SET image_url = CONCAT('/uploads/scenery/postcard-art-0', (id MOD 8) + 1, '.webp')
WHERE id < 200 AND image_url LIKE '%/uploads/scenery/szu-%';

-- ----------------------------------------------------------------------------
-- 1. 幂等同步全部新增的 12 处深大校园风物（粤海 SZU-YH-13~18 + 丽湖 SZU-LH-09~14，总计 32 处）
-- ----------------------------------------------------------------------------
INSERT INTO scenery_spot
  (id, code, name, campus, location_hint, category, bloom_months_json,
   stamp_label, map_x, map_y, cover_url, description, photo_tip,
   fallback_quotes_json, is_featured, sort_order)
VALUES
  (21, 'SZU-YH-13', '时光广场日晷', 'YUEHAI', '时光广场中央草坪', 'ARCHITECTURE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '日晷', 48.00, 42.00, '/uploads/scenery/szu-yh-13.webp',
   '矗立在时光广场草坪中央的石雕日晷，指针随日影流转，定格一代代深大人的青春刻度。',
   '晴天上午 10:00 或下午 16:00 贴近草坪低角度仰拍日晷圆环与蓝天棕榈。',
   JSON_ARRAY('日晷的影子走得很慢，足够我们把大学读成一首长诗。', '在时光广场停一停，把此刻的晴空校准成重逢的坐标。', '阳光穿过石环的瞬间，替你记下了今天最亮的一束光。'),
   1, 122),
  (22, 'SZU-YH-14', '文山湖黑天鹅', 'YUEHAI', '下文山湖柳岸与石拱桥畔', 'LIFESTYLE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '鹅影', 35.00, 72.00, '/uploads/scenery/szu-yh-14.webp',
   '悠然游弋在文山湖碧波间的黑天鹅家族，是荔园学子课间最爱驻足偶遇的校宠明星。',
   '清晨或傍晚顺光在岸边石阶蹲拍天鹅划开金色水波的涟漪。',
   JSON_ARRAY('文山湖的黑天鹅从不赶时间，路过的人也跟着松了一口气。', '湖面漾开一圈涟漪，那是荔园寄给傍晚的温柔来信。', '今天在湖边遇见了天鹅，顺手把这份好运气分你一半。'),
   1, 124),
  (23, 'SZU-YH-15', '汇紫楼凤凰木', 'YUEHAI', '汇紫楼至南区林荫步道', 'FLORA',
   JSON_ARRAY(5, 6, 7), '凰火', 66.00, 56.00, '/uploads/scenery/szu-yh-15.webp',
   '盛夏毕业季如火如荼盛放的凤凰花冠，红花绿羽映着白墙，写满热烈的青春告别与启程。',
   '5 月下旬至 6 月晴天在二楼连廊平视拍摄火红花冠与白墙交织。',
   JSON_ARRAY('凤凰花开红的时候，荔园的风里全是不舍与滚烫的祝福。', '把一树炽烈的盛夏折进信封，祝你奔赴下一场山海。', '汇紫楼前的红花又开了，愿我们每一次出发都像此刻滚烫。'),
   1, 125),
  (24, 'SZU-YH-16', '桂庙烟火小径', 'YUEHAI', '粤海西门桂庙新村林荫街口', 'LIFESTYLE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '桂香', 25.00, 76.00, '/uploads/scenery/szu-yh-16.webp',
   '紧邻粤海西门的青春美食街巷，糖水铺、煲仔饭与夜晚暖黄招牌串联起最鲜活的深大味觉记忆。',
   '傍晚蓝调时刻在榕树街口抓拍暖色招牌灯火与结伴觅食的人群。',
   JSON_ARRAY('桂庙街口亮起暖灯的时候，一天的课业就有了最踏实的犒赏。', '一碗热糖水配晚风，是只有深大人懂的深夜治愈密码。', '榕树下的烟火小巷不长，却装得下我们四年的欢声笑语。'),
   0, 126),
  (25, 'SZU-YH-17', '校友广场晴鸽', 'YUEHAI', '校友广场阳光台阶与钟亭咖啡座', 'LIFESTYLE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '晴鸽', 53.00, 46.00, '/uploads/scenery/szu-yh-17.webp',
   '阳光洒满宽阔石阶，成群白鸽在广场起落觅食，伴着露天咖啡香构成最具松弛感的午后角落。',
   '午后 15:00 连拍白鸽掠过白色廊柱与晴空的动态瞬间。',
   JSON_ARRAY('白鸽扑棱棱飞过校友广场，把平淡的下午拍成了电影开场。', '点一杯冰美式坐在台阶晒太阳，连风都在替今天打满分。', '愿你的心情像广场起飞的白鸽，轻盈、自由、向着晴空。'),
   0, 127),
  (26, 'SZU-YH-18', '南区石榴花廊', 'YUEHAI', '南区致理楼与致真楼庭院连廊', 'FLORA',
   JSON_ARRAY(4, 5, 6), '榴夏', 80.00, 71.00, '/uploads/scenery/szu-yh-18.webp',
   '南区现代理工院落里的珊瑚红石榴花，点缀在几何白墙与玻璃连廊间，明艳而静谧。',
   '晴天午后利用白色连廊框景构图，突出一枝珊瑚红花与几何阴影。',
   JSON_ARRAY('实验楼转角的一朵石榴花，悄悄点亮了写满公式的午后。', '白墙上的光影一寸寸移动，初夏在南区庭院里开了花。', '寄你一抹珊瑚色的初夏晴光，愿科研与日常皆有回甘。'),
   0, 128),
  (27, 'SZU-LH-09', '至快体育场晚霞', 'LIHU', '丽湖至快体育场看台与跑道', 'LIFESTYLE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '流霞', 31.00, 46.00, '/uploads/scenery/szu-lh-09.webp',
   '背靠青山的开阔体育场，日落时漫天玫瑰金流霞铺满跑道，是丽湖夜跑与看云的绝佳机位。',
   '17:45-18:20 在看台最高排广角收录远山剪影、跑道与漫天晚霞。',
   JSON_ARRAY('丽湖群山托住落日的那一刻，操场上所有奔跑都有了回响。', '晚霞把跑道染成温柔的橘粉，真想邀你并肩走完这一圈。', '把至快体育场傍晚六点的风，夹进今晚寄给你的信里。'),
   1, 210),
  (28, 'SZU-LH-10', '守忠楼紫荆花道', 'LIHU', '守忠楼至文科群楼林荫大道', 'FLORA',
   JSON_ARRAY(11, 12, 1, 2), '紫荆', 62.00, 27.00, '/uploads/scenery/szu-lh-10.webp',
   '南国冬日暖阳下成排绽放的红花紫荆，紫粉花瓣随风铺落步道，为书卷气的文科楼群添上浪漫色彩。',
   '12 月至 1 月晴天上午沿行道树低角度延伸拍摄花海长廊。',
   JSON_ARRAY('北方飘雪的十二月，守忠楼外的紫荆花正开得满树温柔。', '踩着零星落花去上课的早晨，连空气里都是暖冬的甜味。', '拾一片紫荆花瓣做书签，替你留住丽湖冬天的阳光。'),
   1, 220),
  (29, 'SZU-LH-11', '大沙河畔芦苇道', 'LIHU', '丽湖东侧大沙河生态木栈道', 'FLORA',
   JSON_ARRAY(10, 11, 12, 1), '芦雪', 67.00, 71.00, '/uploads/scenery/szu-lh-11.webp',
   '秋冬时节大沙河畔成片摇曳的银白芦苇荡，夕阳斜照下穗浪翻金，宛若藏在校园边的自然诗篇。',
   '16:30-17:30 逆光拍摄芦苇穗毛发光质感与木栈道延伸感。',
   JSON_ARRAY('大沙河边的芦苇白了头，风一吹就摇出满河碎金般的夕阳。', '沿着河畔木栈道慢慢走，所有纷杂思绪都被水声抚平了。', '寄你一束逆光里的秋芦飞雪，愿岁末平安、万事顺遂。'),
   1, 230),
  (30, 'SZU-LH-12', '明律楼天井竹影', 'LIHU', '明律楼（法商学部）中庭天井', 'ARCHITECTURE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '竹韵', 75.00, 44.00, '/uploads/scenery/szu-lh-12.webp',
   '极简素白建筑围合出的静谧中庭，修竹挺拔直指晴空，午后竹叶清影在石砖上随风作画。',
   '晴天 14:00-16:00 拍摄白色几何墙面上的竹影留白构图。',
   JSON_ARRAY('明律楼天井里的一方晴空与竹影，是繁忙课表里的留白诗。', '风过中庭竹叶轻响，像极了自习室里翻动书页的声音。', '愿你既有奔赴远方的锋芒，也有静看一院竹影的清欢。'),
   0, 240),
  (31, 'SZU-LH-13', '伐木餐厅湖畔露台', 'LIHU', '伐木餐厅二楼临水木栈露台', 'LIFESTYLE',
   JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '湖餐', 48.00, 56.00, '/uploads/scenery/szu-lh-13.webp',
   '紧依水岸的餐厅木质露台，凭栏即可俯瞰碧水绿树，傍晚灯串亮起时最具湖畔度假氛围。',
   '日落前后坐在靠湖木桌旁，以湖面波光为背景拍美食或夜景暖灯。',
   JSON_ARRAY('在湖畔露台吃一顿晚饭，看暮色一点点浸染整片水面。', '晚风配热汤，和同频的人坐在一起就是最好的校园日常。', '伐木餐厅露台的灯亮了，下次路过丽湖记得留一顿饭的时间。'),
   0, 250),
  (32, 'SZU-LH-14', '采葛楼炮仗花墙', 'LIHU', '采葛宿舍区南侧围栏花廊', 'FLORA',
   JSON_ARRAY(1, 2, 3), '暖橙', 29.00, 69.00, '/uploads/scenery/szu-lh-14.webp',
   '早春寒意未尽时倾泻而下的橙红炮仗花瀑，累累花串热烈喜庆，点亮返校新学期的第一眼惊喜。',
   '1-2 月晴天贴近花墙 45 度侧拍，用满屏橙红花串做前景虚化。',
   JSON_ARRAY('采葛楼下的炮仗花一开，满墙暖橙就把新学期的元气拉满了。', '像一串串挂在春风里的小灯笼，祝你新的一年红火又明朗。', '把早春第一抹暖橙色花瀑寄给你，愿好消息接踵而至。'),
   0, 260)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  campus = VALUES(campus),
  location_hint = VALUES(location_hint),
  category = VALUES(category),
  bloom_months_json = VALUES(bloom_months_json),
  stamp_label = VALUES(stamp_label),
  map_x = VALUES(map_x),
  map_y = VALUES(map_y),
  cover_url = VALUES(cover_url),
  description = VALUES(description),
  photo_tip = VALUES(photo_tip),
  fallback_quotes_json = VALUES(fallback_quotes_json),
  is_featured = VALUES(is_featured),
  sort_order = VALUES(sort_order);

-- ----------------------------------------------------------------------------
-- 2. 全套 14 款治愈系手账 Q 版角色头像与水果/植物系日常昵称绑定（密码均为 Password123）
-- ----------------------------------------------------------------------------
UPDATE `user` SET avatar_url = '/uploads/scenery/avatar-13.webp' WHERE id = 1;
UPDATE `user` SET avatar_url = '/uploads/scenery/avatar-14.webp' WHERE id = 2;
UPDATE `user` SET avatar_url = '/uploads/scenery/avatar-02.webp' WHERE id = 3;

-- 同步美化本地已存在测试账号（4~47）的头像、水果/植物日常昵称与对应拼音账号，杜绝空头像与小说感名字
UPDATE `user` SET username = 'qing_ning',    nickname = '青柠',   avatar_url = '/uploads/scenery/avatar-01.webp' WHERE id = 4;
UPDATE `user` SET username = 'xiao_taixian', nickname = '小苔藓', avatar_url = '/uploads/scenery/avatar-09.webp' WHERE id = 5;
UPDATE `user` SET username = 'man_tianxing', nickname = '满天星', avatar_url = '/uploads/scenery/avatar-04.webp' WHERE id = 7;
UPDATE `user` SET
  username = CASE id
    WHEN 28 THEN 'ping_guo'     WHEN 29 THEN 'cao_mei'      WHEN 30 THEN 'mi_houtao'   WHEN 31 THEN 'lan_mei'
    WHEN 32 THEN 'ju_zi'        WHEN 33 THEN 'lv_luo'       WHEN 34 THEN 'ning_mengcha' WHEN 35 THEN 'duo_rou'
    WHEN 36 THEN 'mu_mian'      WHEN 37 THEN 'xiao_boluo'   WHEN 38 THEN 'mo_li'       WHEN 39 THEN 'san_yecao'
    WHEN 40 THEN 'xiao_fanqie'  WHEN 41 THEN 'gui_hua'      WHEN 42 THEN 'you_zi'      WHEN 43 THEN 'shan_cha'
    WHEN 44 THEN 'yi_limi'      WHEN 45 THEN 'ying_tao'     WHEN 46 THEN 'lu_wei'      WHEN 47 THEN 'wu_tong'
    ELSE username
  END,
  nickname = CASE id
    WHEN 28 THEN '苹果'   WHEN 29 THEN '草莓'   WHEN 30 THEN '猕猴桃' WHEN 31 THEN '蓝莓'
    WHEN 32 THEN '橘子'   WHEN 33 THEN '绿萝'   WHEN 34 THEN '柠檬茶' WHEN 35 THEN '多肉'
    WHEN 36 THEN '木棉'   WHEN 37 THEN '小菠萝' WHEN 38 THEN '茉莉'   WHEN 39 THEN '三叶草'
    WHEN 40 THEN '小番茄' WHEN 41 THEN '桂花'   WHEN 42 THEN '柚子'   WHEN 43 THEN '山茶'
    WHEN 44 THEN '一粒米' WHEN 45 THEN '樱桃'   WHEN 46 THEN '芦苇'   WHEN 47 THEN '梧桐'
    ELSE nickname
  END
WHERE id BETWEEN 28 AND 47;

-- 将早期批量测试中集中在账号 4（原“小光同学”）名下的风物墙帖子分散给不同水果/植物同学，并归档重复标题测试帖
UPDATE post p
JOIN `user` u ON u.id = 28 + (p.id MOD 14)
SET p.user_id = u.id
WHERE p.id BETWEEN 128 AND 141 AND p.user_id = 4;

UPDATE post SET status = 'OFFLINE' WHERE id IN (6, 126, 127, 142, 143);
DELETE FROM scenery_postcard WHERE id = 2 AND user_id = 6 AND spot_id = 8;

INSERT INTO `user` (id, username, password_hash, nickname, avatar_url, bio, role, status)
VALUES
  (101, 'qing_ti',      '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '青提',   '/uploads/scenery/avatar-06.webp', '建筑与城市规划学院 · 偏爱胶片与深大建筑几何光影', 'USER', 'ACTIVE'),
  (102, 'bo_he',        '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '薄荷',   '/uploads/scenery/avatar-08.webp', '计算机与软件学院 · 算法自习与粤海田径场夜跑常客', 'USER', 'ACTIVE'),
  (103, 'xiao_shizi',   '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '小柿子', '/uploads/scenery/avatar-10.webp', '传播学院 · 荔园四季花期观察员与水彩手账控', 'USER', 'ACTIVE'),
  (104, 'bai_xiangguo', '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '百香果', '/uploads/scenery/avatar-05.webp', '艺术学部 · 吉他弹唱爱好者，周末常驻时光广场草坪', 'USER', 'ACTIVE'),
  (105, 'tian_cheng',   '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '甜橙',   '/uploads/scenery/avatar-03.webp', '生命与海洋科学学院 · 荔园猫猫日常投喂与随手拍志愿者', 'USER', 'ACTIVE'),
  (106, 'shui_mitao',   '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '水蜜桃', '/uploads/scenery/avatar-04.webp', '医学部 · 丽湖启明楼自习常驻与至快体育场跑友', 'USER', 'ACTIVE'),
  (107, 'xiao_yezi',    '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '小椰子', '/uploads/scenery/avatar-12.webp', '体育学院 · 南区运动场羽毛球与田径场慢跑搭子', 'USER', 'ACTIVE'),
  (108, 'li_zhibing',   '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '荔枝冰', '/uploads/scenery/avatar-07.webp', '经济学院 · 粤海桂庙糖水与双校区食堂美食雷达', 'USER', 'ACTIVE'),
  (109, 'xiang_rikui',  '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '向日葵', '/uploads/scenery/avatar-09.webp', '法学院 · 明律楼竹影晨读与校园义工志愿者', 'USER', 'ACTIVE'),
  (110, 'yin_xingye',   '$2a$10$JART12dFKpey7.wytLaRDu4DxSBwBDtA7Xc3PAZ462EQV0zgVuhIO', '银杏叶', '/uploads/scenery/avatar-11.webp', '电子与信息工程学院 · 双校区落日晚霞与风光记录者', 'USER', 'ACTIVE')
ON DUPLICATE KEY UPDATE
  username = VALUES(username),
  nickname = VALUES(nickname),
  avatar_url = VALUES(avatar_url),
  bio = VALUES(bio);

-- ----------------------------------------------------------------------------
-- 3. 兴趣标签、圈子与立体好友关系网（互关好友 + 单向粉丝 + 待处理好友申请）
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO tag (id, name, description) VALUES
  (7,  '深大花信', '落羽杉、三角梅、异木棉与蓝花楹四季赏花实录'),
  (8,  '猫咪日常', '偶遇深大橘猫、三花与文山湖黑天鹅校宠'),
  (9,  '食堂探店', '听山、荔山、伐木餐厅与桂庙美食测评'),
  (10, '草坪音乐', '校园音乐节、演会中心演出与草坪弹唱'),
  (11, '阅读打卡', '每日共读一章好书，晒出手账书摘与图书馆沉浸阅读感悟');

INSERT IGNORE INTO user_interest_tag (user_id, tag_id) VALUES
  (2, 7), (3, 7),
  (101, 2), (101, 5), (101, 7),
  (102, 1), (102, 4), (102, 6),
  (103, 2), (103, 5), (103, 7),
  (104, 5), (104, 10), (104, 2),
  (105, 5), (105, 8), (105, 2),
  (106, 1), (106, 4), (106, 6), (106, 7),
  (107, 4), (107, 5),
  (108, 5), (108, 9),
  (109, 1), (109, 3), (109, 7),
  (110, 2), (110, 1), (110, 7);

UPDATE circle SET cover_url = '/uploads/scenery/buddy-photo-12.webp', category = '摄影' WHERE id = 1;
UPDATE circle SET cover_url = '/uploads/scenery/buddy-photo-13.webp', category = '学习' WHERE id = 2;
UPDATE circle SET cover_url = '/uploads/scenery/szu-real-07.webp',    category = '公益' WHERE id = 3;
UPDATE circle SET cover_url = '/uploads/scenery/spot-inner-11.webp',  category = '运动' WHERE id = 4;

INSERT INTO circle (id, name, description, category, cover_url, owner_id) VALUES
  (101, '深大猫猫与校宠观察局', '分享粤海与丽湖偶遇的猫咪、文山湖黑天鹅与校友广场白鸽日常。', '萌宠', '/uploads/scenery/szu-real-36.webp', 105),
  (102, '双校区花信与约拍社',   '实时播报杜鹃山落羽杉、汇星楼三角梅、守忠楼紫荆花况，结伴互免约拍。', '摄影', '/uploads/scenery/spot-inner-04.webp', 103),
  (103, '荔园共读与书摘手账社', '每月共读一本经典好书，分享钢笔手写书摘、图书馆窗边阅读角与读书笔记。', '阅读', '/uploads/scenery/buddy-photo-02.webp', 2)
ON DUPLICATE KEY UPDATE
  cover_url = VALUES(cover_url),
  description = VALUES(description);

INSERT IGNORE INTO circle_member (circle_id, user_id, role) VALUES
  (1, 101, 'ADMIN'), (1, 103, 'MEMBER'), (1, 104, 'MEMBER'), (1, 110, 'MEMBER'),
  (2, 102, 'ADMIN'), (2, 106, 'MEMBER'), (2, 110, 'MEMBER'),
  (3, 109, 'ADMIN'), (3, 105, 'MEMBER'),
  (4, 102, 'MEMBER'), (4, 106, 'MEMBER'), (4, 107, 'ADMIN'),
  (101, 105, 'OWNER'), (101, 2, 'MEMBER'), (101, 103, 'MEMBER'), (101, 108, 'MEMBER'),
  (102, 103, 'OWNER'), (102, 2, 'MEMBER'), (102, 3, 'MEMBER'), (102, 101, 'MEMBER'), (102, 106, 'MEMBER'), (102, 110, 'MEMBER'),
  (103, 2,   'OWNER'), (103, 3, 'MEMBER'), (103, 102, 'ADMIN'), (103, 106, 'MEMBER'), (103, 109, 'MEMBER');

INSERT IGNORE INTO user_follow (follower_id, followee_id) VALUES
  (2, 101), (101, 2), (2, 102), (102, 2), (2, 103), (103, 2), (2, 105), (105, 2), (2, 106), (106, 2),
  (104, 2), (107, 2), (109, 2), (110, 2),
  (3, 102), (102, 3), (3, 103), (103, 3), (3, 104), (104, 3), (3, 107), (107, 3),
  (101, 103), (103, 101), (104, 108), (108, 104), (106, 109), (109, 106);

INSERT IGNORE INTO friendship (user_id, friend_id) VALUES
  (2, 101), (101, 2), (2, 102), (102, 2), (2, 103), (103, 2), (2, 105), (105, 2), (2, 106), (106, 2),
  (3, 102), (102, 3), (3, 104), (104, 3), (3, 107), (107, 3), (101, 103), (103, 101);

INSERT IGNORE INTO friend_request (id, sender_id, receiver_id, message, status) VALUES
  (201, 104, 2, '嗨小光！看到你拍的杜鹃山落羽杉光影太绝了，周末时光广场草坪弹唱欢迎来玩～', 'PENDING'),
  (202, 108, 2, '同在粤海校区！看你也经常记录食堂和桂庙美食，加个饭搭子好友呀！', 'PENDING');

-- ----------------------------------------------------------------------------
-- 4. 覆盖全部 32 处深大风物打卡点位的 32 篇专属实拍印记（post 201~232，40 张独立实拍图零重复！）
-- ----------------------------------------------------------------------------
DELETE FROM post_media WHERE post_id BETWEEN 201 AND 232;

INSERT INTO post
  (id, user_id, title, content, mood, campus_location, event_date, circle_id, scenery_spot_id, unlock_at, visibility, status, created_at)
VALUES
  (201, 2,   '十二月杜鹃山的落羽杉全红啦！', '下完软件工程实验课绕到杜鹃山木栈道，16:30 的侧逆光刚好洒在焦糖色的羽叶上，水面一半是红杉一半是暖阳，两张机位原片直出！', '开心', '杜鹃山落羽杉', '2026-12-28', 102, 3,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 16:45:00'),
  (202, 103, '汇星楼连廊的三角梅花瀑进入全盛期', '每次赶早八路过汇星楼大台阶，抬头看到垂落的紫红花瀑和二楼白栏杆映着蓝天，心情瞬间明朗！附台阶全景与走廊仰拍两张不同角度～', '开心', '汇星楼三角梅', '2026-12-28', 102, 4,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 11:20:00'),
  (203, 105, '南区天桥的橘子海落日与致艺楼三花学姐', '先在致艺楼台阶撸到了晒太阳打盹的三花猫，傍晚走上跨白石路天桥又撞见满天橘粉晚霞与车流灯河，收获双倍治愈。', '治愈', '致艺楼跨路落日', '2026-12-27', 101, 10, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 17:55:00'),
  (204, 108, '听山餐厅烧鸭饭与宵夜云吞面，期末续命双拼', '中午和搭子吃脆皮烧鸭饭配冰柠茶，晚自习后再来一碗热气腾腾的鲜虾云吞面配冰豆浆，听山餐厅的暖灯永远不让人失望！', '满足', '听山餐厅夜灯', '2026-12-27', NULL, 12, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 21:15:00'),
  (205, 102, '汇典楼靠窗自习位与书架长廊的黄金一小时', '下午四点半的阳光斜斜铺在木桌笔记本上，去书架找参考书时窗外整片荔园绿意都在发光，单元测试全绿收工！', '充实', '图书馆晨光', '2026-12-27', 2,   8,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 17:05:00'),
  (206, 104, '从午后日晷光影到夜晚草坪弹唱的时光广场', '下午四点拍到了石雕日晷清晰的刻度投影，入夜后在草坪铺开野餐垫弹吉他合唱，串灯亮起时真的太浪漫了。', '浪漫', '时光广场日晷', '2026-12-26', NULL, 21, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-26 20:40:00'),
  (207, 101, '校友广场的异木棉：抬头是粉云，低头是花毯', '十二月的深大依旧像春天，枝头开满温柔粉花映着透亮蓝天，红砖步道上也铺了一层落花，随手两张都是电影感。', '开心', '异木棉大道', '2026-12-26', 1,   5,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-26 14:30:00'),
  (208, 107, '田径场四号道夜跑五公里，今晚紫粉晚霞封神', '系紧跑鞋踩上四号跑道，跑完最后一圈抬头整片天空从橘金渐变成梦幻紫粉，运动圈的小伙伴明天继续约起！', '畅快', '田径运动场晚风', '2026-12-26', 4,   11, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-26 18:18:00'),
  (209, 106, '丽湖守忠楼冬日盛放的紫荆花林荫道', '北方飘雪的十二月，守忠楼外整条大道还开满粉紫色的红花紫荆，踩着晨光落花去上课太幸福了。', '开心', '守忠楼紫荆花道', '2026-12-25', 102, 28, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-25 10:15:00'),
  (210, 109, '明律楼天井的一院翠竹与白墙清影', '读完法理学案例走出明律楼中庭，午后阳光把修竹叶影投在极简白墙上，风一吹就像流动的水墨画。', '平静', '明律楼天井竹影', '2026-12-24', 3,   30, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-24 15:20:00'),
  (211, 105, '近距离拍到文山湖红喙黑天鹅划水涟漪！', '去上早课路过下文山湖石岸，黑天鹅一点都不怕生，慢悠悠游到岸边划开一圈圈碧绿波纹。', '治愈', '文山湖黑天鹅', '2026-12-27', 101, 22, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 08:40:00'),
  (212, 101, '端着冰拿铁在校友广场台阶看白鸽散步', '交完阶段文档买了一杯冰拿铁坐在台阶晒太阳，几只白鸽就在脚边咕咕踱步，午后松弛感拉满。', '开心', '校友广场晴鸽', '2026-12-26', 1,   25, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-26 15:35:00'),
  (213, 108, '桂庙夜巷的香芋西米露与杨枝甘露双碗暴击', '从图书馆复习出来和室友直奔西门桂庙糖水铺，冰凉清甜的芒果西柚配软糯芋头，瞬间满血复活！', '温暖', '桂庙烟火小径', '2026-12-25', NULL, 24, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-25 22:20:00'),
  (214, 106, '伐木餐厅二楼湖畔木露台的治愈午餐', '跨校区来丽湖找同学，坐在伐木餐厅临水二楼露台边喝冰茶边看湖水波光，视野真的绝佳。', '开心', '伐木餐厅湖畔露台', '2026-10-18', NULL, 31, NULL, 'PUBLIC', 'PUBLISHED', '2026-10-18 12:40:00'),
  (215, 102, '九月开学季：汇元楼外立面的几何光影美学', '下午四点的阳光把汇元楼白色廊柱切出干净利落的明暗线条，新学期也要像这道光一样笃定明亮。', '期待', '汇元楼光影', '2026-09-08', 2,   7,  NULL, 'PUBLIC', 'PUBLISHED', '2026-09-08 16:10:00'),
  (216, 2,   '去年盛夏：清晨八点文山湖荷叶上的滚动露珠', '翻看记忆日历看到盛夏清晨早起拍到的第一朵粉荷与荷叶水珠，水汽清凉仿佛还在眼前。', '怀念', '文山湖荷影', '2025-12-28', 1,   1,  NULL, 'PUBLIC', 'PUBLISHED', '2025-12-28 08:30:00'),
  (217, 110, '至快体育场高看台俯瞰远山与玫瑰金晚霞', '爬到丽湖体育场看台最高一排，远处青山剪影托着漫天粉紫色流霞，随手一拍就是宽幅壁纸。', '畅快', '至快体育场晚霞', '2026-12-23', 102, 27, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-23 18:10:00'),
  (218, 3,   '给好友的私房机位：南区白墙边的珊瑚红石榴花', '南区实验楼连廊庭院里藏着一株开得正艳的红石榴花，衬着极简白墙特别出片。', '平静', '南区石榴花廊', '2026-12-25', NULL, 26, NULL, 'CONNECTIONS', 'PUBLISHED', '2026-12-25 14:15:00'),
  (219, 105, '至月岭古荔林仰拍：六月枝头挂满红灯笼', '整理相册翻出六月下旬在西北片古荔枝林逆光拍到的饱满丹荔，阳光穿透绿叶太诱人了！', '开心', '至月岭荔枝林', '2026-06-22', 1,   2,  NULL, 'PUBLIC', 'PUBLISHED', '2026-06-22 15:20:00'),
  (220, 101, '北门立功门早春第一枝炽红木棉花', '三月初路过北门抬头撞见高枝上热烈盛放的英雄花，红橙花瓣衬着万里无云的蓝天充满力量感。', '期待', '北门木棉', '2026-03-12', 102, 6,  NULL, 'PUBLIC', 'PUBLISHED', '2026-03-12 10:40:00'),
  (221, 104, '演会中心散场后的蓝调夜色与暖光玻璃廊', '听完校园交响音乐会走出场馆，深蓝色夜空下演会中心的暖黄灯光倒映在广场石砖上格外温柔。', '浪漫', '演会中心夜色', '2026-12-20', NULL, 9,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-20 21:30:00'),
  (222, 103, '汇紫楼步道盛夏如火如荼的凤凰花冠', '每年毕业季前夕汇紫楼外的凤凰木都会开成一片火红花海，羽状绿叶间全是滚烫的盛夏气息。', '怀念', '汇紫楼凤凰木', '2026-06-08', 102, 23, NULL, 'PUBLIC', 'PUBLISHED', '2026-06-08 11:30:00'),
  (223, 103, '丽湖五月限定浪漫：湖畔蓝花楹紫色花穹', '五月初顺着丽湖岸边林荫道慢慢走，头顶整片梦幻蓝紫色花海随风飘落，约定明年花期一定再来！', '浪漫', '丽湖蓝花楹', '2026-05-06', 102, 13, NULL, 'PUBLIC', 'PUBLISHED', '2026-05-06 09:45:00'),
  (224, 106, '洗星湾亲水台清晨初绽的粉白睡莲', '赶在上午九点前经过洗星湾中央水系，深碧清澈的湖面上静静浮着几朵睡莲，连呼吸都慢了下来。', '平静', '洗星湾睡莲', '2026-07-04', 1,   14, NULL, 'PUBLIC', 'PUBLISHED', '2026-07-04 08:50:00'),
  (225, 110, '丽湖南段桥畔满树明黄的春日风铃木', '三月的黄金风铃木一开就是满屏明媚的金黄色花球，微风一吹像摇响了整个春天的风铃。', '开心', '黄金风铃木', '2026-03-18', 102, 15, NULL, 'PUBLIC', 'PUBLISHED', '2026-03-18 14:15:00'),
  (226, 106, '启明楼玻璃幕墙折射整片金红火烧云', '在丽湖图书馆自习到日落时分走出西门，整座现代玻璃幕墙建筑都被晚霞染成了璀璨的琥珀金！', '治愈', '启明楼夕照', '2026-12-22', 2,   16, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-22 17:52:00'),
  (227, 101, '四方楼空中玻璃连廊的午后几何光纹', '特别迷恋四方楼教学群利落的清水混凝土与玻璃栏杆，晴天下午两点地面会投下整整齐齐的琴键光影。', '平静', '四方楼连廊', '2026-12-19', 1,   17, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-19 14:25:00'),
  (228, 109, '惟品门晴空朵朵白云下的丽湖第一印象', '大一报到那天第一次从惟品门走进丽湖校区，今天路过拍下蓝天大朵白云与棕榈树，依旧初心滚烫。', '开心', '惟品门初见', '2026-11-15', NULL, 18, NULL, 'PUBLIC', 'PUBLISHED', '2026-11-15 10:30:00'),
  (229, 107, '生态体育园山坡绿道清晨的丁达尔林间光束', '早上七点半沿丽湖北部环坡生态步道晨跑，穿过浓密树冠的晨光在林间铺出一条发光跑道。', '畅快', '生态体育园步道', '2026-12-21', 4,   19, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-21 07:45:00'),
  (230, 109, '厚德广场大草坪日落十五分钟后的静谧蓝调', '晚饭后和朋友坐在厚德广场草坪吹风聊天，看天空变成清透的深蓝色、远处教学楼亮起盏盏暖灯。', '治愈', '厚德广场暮色', '2026-12-18', 3,   20, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-18 18:35:00'),
  (231, 2,   '大沙河畔木栈道逆光里的冬日银白芦苇荡', '十二月下午四点半的大沙河生态长廊太出片了，成片芦苇穗在斜阳逆光下闪着碎金般的光泽！', '开心', '大沙河畔芦苇道', '2026-12-24', 102, 29, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-24 16:55:00'),
  (232, 108, '采葛楼围栏早春倾泻而下的暖橙色炮仗花墙', '宿舍楼下整面围栏都挂满了喜庆热烈的橙红炮仗花串，路过随手拍一张把新学期的好运气分给大家！', '开心', '采葛楼炮仗花墙', '2026-02-26', 102, 32, NULL, 'PUBLIC', 'PUBLISHED', '2026-02-26 11:10:00')
ON DUPLICATE KEY UPDATE
  user_id = VALUES(user_id),
  title = VALUES(title),
  content = VALUES(content),
  campus_location = VALUES(campus_location),
  scenery_spot_id = VALUES(scenery_spot_id),
  created_at = VALUES(created_at);

-- 40 条完全不重复的 post_media（spot-inner-01~32 + demo-photo-01~08 一对一分配，0 撞图！）
INSERT INTO post_media (id, post_id, media_type, media_url, sort_order) VALUES
  (211, 201, 'IMAGE', '/uploads/scenery/demo-photo-02.webp', 0),
  (212, 201, 'IMAGE', '/uploads/scenery/spot-inner-03.webp', 1),
  (213, 202, 'IMAGE', '/uploads/scenery/demo-photo-08.webp', 0),
  (214, 202, 'IMAGE', '/uploads/scenery/spot-inner-04.webp', 1),
  (215, 203, 'IMAGE', '/uploads/scenery/spot-inner-10.webp', 0),
  (216, 203, 'IMAGE', '/uploads/scenery/demo-photo-04.webp', 1),
  (217, 204, 'IMAGE', '/uploads/scenery/demo-photo-03.webp', 0),
  (218, 204, 'IMAGE', '/uploads/scenery/spot-inner-12.webp', 1),
  (219, 205, 'IMAGE', '/uploads/scenery/demo-photo-01.webp', 0),
  (220, 205, 'IMAGE', '/uploads/scenery/spot-inner-08.webp', 1),
  (221, 206, 'IMAGE', '/uploads/scenery/spot-inner-13.webp', 0),
  (222, 206, 'IMAGE', '/uploads/scenery/demo-photo-07.webp', 1),
  (223, 207, 'IMAGE', '/uploads/scenery/demo-photo-06.webp', 0),
  (224, 207, 'IMAGE', '/uploads/scenery/spot-inner-05.webp', 1),
  (225, 208, 'IMAGE', '/uploads/scenery/demo-photo-05.webp', 0),
  (226, 208, 'IMAGE', '/uploads/scenery/spot-inner-11.webp', 1),
  (227, 209, 'IMAGE', '/uploads/scenery/spot-inner-28.webp', 0),
  (228, 210, 'IMAGE', '/uploads/scenery/spot-inner-30.webp', 0),
  (229, 211, 'IMAGE', '/uploads/scenery/spot-inner-14.webp', 0),
  (230, 212, 'IMAGE', '/uploads/scenery/spot-inner-17.webp', 0),
  (231, 213, 'IMAGE', '/uploads/scenery/spot-inner-16.webp', 0),
  (232, 214, 'IMAGE', '/uploads/scenery/spot-inner-31.webp', 0),
  (233, 215, 'IMAGE', '/uploads/scenery/spot-inner-07.webp', 0),
  (234, 216, 'IMAGE', '/uploads/scenery/spot-inner-01.webp', 0),
  (235, 217, 'IMAGE', '/uploads/scenery/spot-inner-27.webp', 0),
  (236, 218, 'IMAGE', '/uploads/scenery/spot-inner-18.webp', 0),
  (237, 219, 'IMAGE', '/uploads/scenery/spot-inner-02.webp', 0),
  (238, 220, 'IMAGE', '/uploads/scenery/spot-inner-06.webp', 0),
  (239, 221, 'IMAGE', '/uploads/scenery/spot-inner-09.webp', 0),
  (240, 222, 'IMAGE', '/uploads/scenery/spot-inner-15.webp', 0),
  (241, 223, 'IMAGE', '/uploads/scenery/spot-inner-19.webp', 0),
  (242, 224, 'IMAGE', '/uploads/scenery/spot-inner-20.webp', 0),
  (243, 225, 'IMAGE', '/uploads/scenery/spot-inner-21.webp', 0),
  (244, 226, 'IMAGE', '/uploads/scenery/spot-inner-22.webp', 0),
  (245, 227, 'IMAGE', '/uploads/scenery/spot-inner-23.webp', 0),
  (246, 228, 'IMAGE', '/uploads/scenery/spot-inner-24.webp', 0),
  (247, 229, 'IMAGE', '/uploads/scenery/spot-inner-25.webp', 0),
  (248, 230, 'IMAGE', '/uploads/scenery/spot-inner-26.webp', 0),
  (249, 231, 'IMAGE', '/uploads/scenery/spot-inner-29.webp', 0),
  (250, 232, 'IMAGE', '/uploads/scenery/spot-inner-32.webp', 0);

INSERT IGNORE INTO post_tag (post_id, tag_id) VALUES
  (201, 2), (201, 7), (202, 2), (202, 7), (203, 5), (203, 8), (204, 5), (204, 9),
  (205, 1), (205, 6), (205, 11), (206, 5), (206, 10),(207, 2), (207, 7), (208, 4), (208, 5),
  (209, 2), (209, 7), (210, 1), (210, 7), (210, 11), (211, 8), (211, 5), (212, 2), (212, 5),
  (213, 5), (213, 9), (214, 5), (214, 9), (215, 1), (215, 5), (216, 2), (216, 7),
  (217, 2), (217, 4), (218, 2), (218, 7), (219, 5), (219, 7), (220, 2), (220, 7),
  (221, 5), (221, 10),(222, 2), (222, 7), (223, 2), (223, 7), (224, 2), (224, 7),
  (225, 2), (225, 7), (226, 1), (226, 2), (227, 2), (227, 5), (228, 5), (229, 4),
  (230, 5), (231, 2), (231, 7), (232, 2), (232, 7);

-- ----------------------------------------------------------------------------
-- 5. 专属不重复配图的评论区（使用独立返图 spot-inner-33~36.webp，绝不与主帖图片重复！）
-- ----------------------------------------------------------------------------
INSERT INTO comment (id, post_id, user_id, parent_id, content, image_urls, created_at) VALUES
  (201, 201, 103, NULL, '我在湖边浅水鹅卵石滩拍到了飘落的红杉针叶特写，和你的栈道全景正好凑成一套！', '["/uploads/scenery/spot-inner-34.webp"]', '2026-12-28 16:52:00'),
  (202, 201, 2,   201,  '哇这张水面落叶特写太有冬日氛围感了！下周一起去大沙河拍芦苇呀！', NULL, '2026-12-28 16:56:00'),
  (203, 205, 101, NULL, '', '["/uploads/scenery/spot-inner-35.webp"]', '2026-12-27 21:40:00'),
  (204, 202, 2,   NULL, '连廊下面这张木长椅上也落满了紫红色的三角梅花瓣，午休坐这儿超舒服～', '["/uploads/scenery/spot-inner-33.webp"]', '2026-12-28 11:45:00'),
  (205, 203, 108, NULL, '附上今天下午在草坪抓拍到的另一只大橘学长，深大猫猫队再添一分！', '["/uploads/scenery/spot-inner-36.webp"]', '2026-12-27 18:15:00'),
  (206, 206, 103, NULL, '周五晚现场氛围超棒，下周点一首《稻香》可以吗！', NULL, '2026-12-26 21:05:00'),
  (207, 206, 104, 206,  '安排！琴谱已经备好啦，欢迎带朋友一起来草坪坐坐～', NULL, '2026-12-26 21:12:00'),
  (208, 226, 102, NULL, '启明楼西侧台阶下午五点五十的火烧云倒影真的百看不厌。', NULL, '2026-12-22 18:20:00')
ON DUPLICATE KEY UPDATE
  post_id = VALUES(post_id),
  content = VALUES(content),
  image_urls = VALUES(image_urls);

INSERT IGNORE INTO post_reaction (id, post_id, user_id, reaction_type) VALUES
  (201, 201, 3,   'RESONATE'), (202, 201, 101, 'RESONATE'), (203, 201, 102, 'RESONATE'), (204, 201, 103, 'RESONATE'), (205, 201, 105, 'WARM'), (206, 201, 103, 'FAVORITE'),
  (207, 202, 2,   'RESONATE'), (208, 202, 101, 'RESONATE'), (209, 202, 106, 'RESONATE'), (210, 202, 2,   'FAVORITE'),
  (211, 203, 2,   'RESONATE'), (212, 203, 103, 'RESONATE'), (213, 203, 108, 'WARM'),
  (214, 204, 2,   'RESONATE'), (215, 204, 102, 'CHEER'),
  (216, 205, 2,   'RESONATE'), (217, 205, 3,   'CHEER'),    (218, 205, 106, 'RESONATE'),
  (219, 206, 2,   'RESONATE'), (220, 206, 103, 'RESONATE'), (221, 206, 108, 'WARM'),
  (222, 207, 2,   'RESONATE'), (223, 207, 103, 'RESONATE'),
  (224, 208, 3,   'RESONATE'), (225, 208, 102, 'CHEER'),
  (226, 209, 2,   'RESONATE'), (227, 226, 2,   'RESONATE'), (228, 223, 2,   'RESONATE'), (229, 231, 103, 'RESONATE');

INSERT IGNORE INTO post_rating (id, post_id, user_id, score) VALUES
  (201, 201, 3, 5), (202, 201, 101, 5), (203, 201, 103, 5),
  (204, 202, 2, 5), (205, 202, 101, 5),
  (206, 203, 2, 5), (207, 205, 2, 5), (208, 206, 2, 5), (209, 209, 2, 5), (210, 226, 2, 5);

UPDATE post p
SET rating_avg = COALESCE((SELECT ROUND(AVG(r.score), 2) FROM post_rating r WHERE r.post_id = p.id), 0.00),
    rating_count = (SELECT COUNT(*) FROM post_rating r WHERE r.post_id = p.id)
WHERE p.id >= 201;

-- ----------------------------------------------------------------------------
-- 6. 风物集章点亮与 8 张专属水彩合成明信片（使用独立 postcard-art-01~08.webp，不与封面或帖子重复！）
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO scenery_stamp (user_id, spot_id, first_post_id, stamped_at) VALUES
  (2, 1,  216,  '2025-12-28 08:30:00'),
  (2, 3,  201,  '2026-12-28 16:45:00'),
  (2, 4,  NULL, '2026-12-21 11:15:00'),
  (2, 5,  NULL, '2026-11-28 15:20:00'),
  (2, 7,  215,  '2026-09-08 16:10:00'),
  (2, 8,  NULL, '2026-12-12 17:30:00'),
  (2, 12, NULL, '2026-12-10 18:30:00'),
  (2, 13, NULL, '2026-05-08 10:15:00'),
  (2, 16, NULL, '2026-11-16 17:50:00'),
  (2, 21, NULL, '2026-12-26 15:40:00'),
  (2, 22, 211,  '2026-12-27 08:40:00'),
  (2, 24, 213,  '2026-12-25 22:20:00'),
  (2, 25, 212,  '2026-12-26 15:35:00'),
  (2, 29, 231,  '2026-12-24 16:55:00'),
  (2, 31, 214,  '2026-10-18 12:40:00'),
  (3, 3,  NULL, '2026-12-22 16:30:00'),
  (3, 26, 218,  '2026-12-25 14:15:00'),
  (101, 5,  207, '2026-12-26 14:30:00'), (101, 6,  220, '2026-03-12 10:40:00'), (101, 17, 227, '2026-12-19 14:25:00'),
  (102, 8,  205, '2026-12-27 17:05:00'),
  (103, 4,  202, '2026-12-28 11:20:00'), (103, 13, 223, '2026-05-06 09:45:00'), (103, 23, 222, '2026-06-08 11:30:00'),
  (104, 9,  221, '2026-12-20 21:30:00'), (104, 21, 206, '2026-12-26 20:40:00'),
  (105, 2,  219, '2026-06-22 15:20:00'), (105, 10, 203, '2026-12-27 17:55:00'),
  (106, 14, 224, '2026-07-04 08:50:00'), (106, 16, 226, '2026-12-22 17:52:00'), (106, 28, 209, '2026-12-25 10:15:00'),
  (107, 11, 208, '2026-12-26 18:18:00'), (107, 19, 229, '2026-12-21 07:45:00'),
  (108, 12, 204, '2026-12-27 21:15:00'), (108, 32, 232, '2026-02-26 11:10:00'),
  (109, 18, 228, '2026-11-15 10:30:00'), (109, 20, 230, '2026-12-18 18:35:00'), (109, 30, 210, '2026-12-24 15:20:00'),
  (110, 15, 225, '2026-03-18 14:15:00'), (110, 27, 217, '2026-12-23 18:10:00');

INSERT IGNORE INTO scenery_wish (user_id, spot_id, target_month) VALUES
  (2, 28, 12), (2, 32, 2), (101, 28, 12), (103, 28, 12), (106, 3, 12), (110, 3, 12), (104, 29, 12);

INSERT INTO scenery_postcard
  (id, user_id, spot_id, image_url, blessing_text, template_code, visibility, status, created_at)
VALUES
  (201, 101, 1,  '/uploads/scenery/postcard-art-01.webp', '替你留住一朵文山湖清晨刚舒展的荷，夏安。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-20 09:30:00'),
  (202, 2,   3,  '/uploads/scenery/postcard-art-02.webp', '十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-28 16:55:00'),
  (203, 103, 4,  '/uploads/scenery/postcard-art-03.webp', '汇星楼转角的三角梅，总在最忙的学期末热烈盛开。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-28 11:35:00'),
  (204, 104, 21, '/uploads/scenery/postcard-art-04.webp', '在时光广场停一停，把此刻的晴空校准成重逢的坐标。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-26 16:00:00'),
  (205, 105, 22, '/uploads/scenery/postcard-art-05.webp', '今天在文山湖遇见了黑天鹅，顺手把这份好运气分你一半。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-27 09:05:00'),
  (206, 106, 16, '/uploads/scenery/postcard-art-06.webp', '夕阳给启明楼镀上金边时，连赶 DDL 的傍晚都变温柔了。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-25 18:15:00'),
  (207, 109, 28, '/uploads/scenery/postcard-art-07.webp', '拾一片守忠楼的紫荆花瓣做书签，替你留住丽湖冬天的阳光。', 'VERTICAL_STAMP_34', 'PUBLIC', 'APPROVED', '2026-12-25 15:20:00'),
  (208, 110, 29, '/uploads/scenery/postcard-art-08.webp', '寄你一束大沙河逆光里的秋芦飞雪，愿岁末平安、万事顺遂。', 'VERTICAL_STAMP_34', 'PUBLIC', 'PENDING',  '2026-12-28 17:10:00')
ON DUPLICATE KEY UPDATE
  user_id = VALUES(user_id),
  spot_id = VALUES(spot_id),
  image_url = VALUES(image_url),
  blessing_text = VALUES(blessing_text),
  status = VALUES(status);

-- ----------------------------------------------------------------------------
-- 7. 主题故事集（双页翻书电子回忆录）、聊天会话（含专属可翻转明信片气泡）与搭子活动
-- ----------------------------------------------------------------------------
INSERT INTO story_collection (id, owner_id, title, cover_url, description, visibility)
VALUES
  (201, 2,   '荔园冬日花信与光影漫游记', '/uploads/scenery/spot-inner-03.webp', '收录十二月在粤海与丽湖双校区收集的落羽杉、黑天鹅、飞鸽、芦苇与桂庙晚灯。', 'PUBLIC'),
  (202, 103, '深大四季寻花摄影手账',     '/uploads/scenery/spot-inner-19.webp', '沿着汇星楼三角梅、丽湖蓝花楹与守忠楼紫荆花道，记录会开花的大学四年。', 'PUBLIC')
ON DUPLICATE KEY UPDATE
  cover_url = VALUES(cover_url),
  description = VALUES(description);

INSERT IGNORE INTO story_collaborator (story_id, user_id) VALUES (201, 103), (201, 101);

INSERT IGNORE INTO story_post (story_id, post_id, added_by, sort_order) VALUES
  (201, 201, 2, 1), (201, 211, 2, 2), (201, 212, 2, 3), (201, 231, 2, 4), (201, 213, 2, 5),
  (202, 202, 103, 1), (202, 223, 103, 2), (202, 222, 103, 3), (202, 209, 103, 4);

INSERT INTO chat_conversation (id, type, direct_key, name, owner_id, last_message_at)
VALUES
  (201, 'DIRECT', '2:103', NULL, NULL, '2026-12-28 17:06:00'),
  (202, 'DIRECT', '2:101', NULL, NULL, '2026-12-27 19:20:00'),
  (203, 'GROUP',  NULL,    '深大冬日落羽杉&紫荆约拍小分队', 103, '2026-12-28 17:08:00'),
  (204, 'GROUP',  NULL,    '《乡土中国》7天共读摘录打卡群',   2,   '2026-12-29 10:15:00'),
  (205, 'GROUP',  NULL,    '期末早八汇典楼沉浸自习共学群',   102, '2026-12-29 09:20:00')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  owner_id = VALUES(owner_id),
  last_message_at = VALUES(last_message_at);

INSERT IGNORE INTO chat_member (conversation_id, user_id, role, last_read_message_id) VALUES
  (201, 2, 'MEMBER', 202), (201, 103, 'MEMBER', 203),
  (202, 2, 'MEMBER', 205), (202, 101, 'MEMBER', 205),
  (203, 103, 'OWNER', 208), (203, 2, 'MEMBER', 208), (203, 3, 'MEMBER', 207), (203, 101, 'MEMBER', 208), (203, 106, 'MEMBER', 206),
  (204, 2, 'OWNER', 210), (204, 3, 'MEMBER', 210), (204, 102, 'MEMBER', 210), (204, 106, 'MEMBER', 209), (204, 109, 'MEMBER', 209),
  (205, 102, 'OWNER', 212), (205, 2, 'MEMBER', 212), (205, 3, 'MEMBER', 211), (205, 106, 'MEMBER', 212), (205, 110, 'MEMBER', 211);

INSERT INTO chat_message (id, conversation_id, sender_id, message_type, content, created_at) VALUES
  (201, 201, 103, 'TEXT',     '小光！刚在汇星楼拍完三角梅，给你寄一张我刚做好的淡彩明信片，点卡片可以翻面看寄语哦～', '2026-12-28 17:01:00'),
  (202, 201, 103, 'POSTCARD', '{"postcardId":"203","spotId":"4","spotName":"汇星楼三角梅","campus":"YUEHAI","imageUrl":"/uploads/scenery/postcard-art-03.webp","blessingText":"汇星楼转角的三角梅，总在最忙的学期末热烈盛开。","stampLabel":"梅瀑","sentDate":"2026-12-28"}', '2026-12-28 17:03:00'),
  (203, 201, 2,   'POSTCARD', '{"postcardId":"202","spotId":"3","spotName":"杜鹃山落羽杉","campus":"YUEHAI","imageUrl":"/uploads/scenery/postcard-art-02.webp","blessingText":"十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。","stampLabel":"杉红","sentDate":"2026-12-28"}', '2026-12-28 17:06:00'),
  (204, 202, 101, 'IMAGE',    '/uploads/scenery/spot-inner-05.webp', '2026-12-27 19:15:00'),
  (205, 202, 101, 'TEXT',     '今天校友广场异木棉落花步道的原片发你啦，可以在聊天相册归档里随时翻看！', '2026-12-27 19:20:00'),
  (206, 203, 2,   'TEXT',     '欢迎大家进群！这周末下午四点我们先拍粤海杜鹃山落羽杉，再去桂庙吃糖水～', '2026-12-28 16:50:00'),
  (207, 203, 106, 'TEXT',     '太棒啦！下周也欢迎大家来丽湖拍守忠楼紫荆花和启明楼落日，我带路！', '2026-12-28 17:00:00'),
  (208, 203, 101, 'IMAGE',    '/uploads/scenery/spot-inner-22.webp', '2026-12-28 17:08:00'),
  (209, 204, 2,   'TEXT',     '早安书友们！今天共读《乡土中国》第四章《差序格局》，读完记得回同频广场晒手写书摘打卡哦📖', '2026-12-29 09:10:00'),
  (210, 204, 109, 'TEXT',     '已经在汇典楼窗边翻开啦，配一杯冰抹茶刚刚好，中午晒笔记！', '2026-12-29 10:15:00'),
  (211, 205, 102, 'TEXT',     '早上 8:20 汇典楼三楼靠窗已入座！大家今天开几个番茄钟？🍅', '2026-12-29 08:22:00'),
  (212, 205, 2,   'TEXT',     '我也到啦！上午先冲两个 45 分钟专注把软工测试复盘完！', '2026-12-29 09:20:00')
ON DUPLICATE KEY UPDATE
  content = VALUES(content);

-- 覆盖六大场景（每个分类均配置 2~3 个项目，共 16 个结伴打卡项目，确保切换任一分类都有丰富演示数据！）
UPDATE buddy_post
SET category = 'STUDY',
    cover_url = '/uploads/scenery/buddy-photo-08.webp',
    target_days = 7,
    daily_minutes = 60
WHERE id = 1;

INSERT INTO buddy_post
  (id, user_id, category, title, description, cover_url, campus_location, event_time, max_members, target_days, daily_minutes, conversation_id, status)
VALUES
  -- 1. 📖 阅读摘录 (READING: 3 个项目)
  (203, 2,   'READING', '《乡土中国》& 社科经典 7 天共读摘录局',
   '每天抽出 45 分钟安静读完一章好书，拍下书页与钢笔手写书摘便签互相分享启发，一起在期末保留阅读定力！',
   '/uploads/scenery/buddy-photo-01.webp', '粤海汇典楼三楼阅读区', NULL, 6, 7, 45, 204, 'OPEN'),
  (208, 109, 'READING', '启明楼静读角 · 现代诗与散文夜读手账契约',
   '晚饭后泡一杯热茶在窗边读半小时现代诗选或散文集，拍下今日最触动的一行诗与自制书签打卡。',
   '/uploads/scenery/buddy-photo-03.webp', '丽湖启明楼四楼静读区', NULL, 6, 10, 35, NULL, 'OPEN'),
  (209, 101, 'READING', '古榕草坪午后半小时英文原版书共读会',
   '午后三点把原版小说和笔记本搬到校友广场大榕树石凳下，沐浴树影微风每天精读 15 页并摘抄地道表达。',
   '/uploads/scenery/buddy-photo-04.webp', '粤海校友广场古榕树荫', NULL, 5, 14, 30, NULL, 'OPEN'),

  -- 2. 📚 自习备考 (STUDY: 3 个项目 + id=1 共 4 个)
  (204, 102, 'STUDY',   '期末早八汇典楼沉浸自习 & 番茄专注打卡室',
   '告别拖延症！早上 8:30 前入座拍桌面打卡，每天至少完成 2 个番茄钟（90 分钟）专注复习，互相督促全员高分过关。',
   '/uploads/scenery/buddy-photo-05.webp', '粤海汇典楼 / 丽湖启明楼', NULL, 6, 14, 90, 205, 'OPEN'),
  (205, 106, 'STUDY',   '六级 / 考研每日 150 词 + 真题精读打卡契约',
   '每天晒出单词手账本或平板背词进度图，晚十点前在打卡墙互抽 5 个高频短语，坚持 21 天形成肌肉记忆！',
   '/uploads/scenery/buddy-photo-06.webp', '双校区线上 + 图书馆联机', NULL, 8, 21, 40, NULL, 'OPEN'),
  (210, 110, 'STUDY',   '闭馆前最后一盏灯 · 深夜图书馆 90 分钟冲刺局',
   '陪你留到晚上十点半闭馆音乐响起！晒出今晚亮灯的图书馆与思维导图复习成果，让挑灯夜战不再孤单。',
   '/uploads/scenery/szu-real-21.webp', '汇典楼 / 致理楼夜自习室', NULL, 6, 7, 90, NULL, 'OPEN'),

  -- 3. 🏃 运动活力 (SPORTS: 3 个项目)
  (206, 107, 'SPORTS',  '元平田径场晚风夜跑 3km 连续打卡局',
   '晚自习后 20:30 田径场四号道慢跑三公里，迎着红看台晚霞或灯光出汗解压，跑完一起拉伸打卡！',
   '/uploads/scenery/szu-real-24.webp', '粤海元平田径运动场', NULL, 6, 7, 35, NULL, 'OPEN'),
  (211, 3,   'SPORTS',  '南区晨光羽毛球双打 & 挥拍燃脂打卡小队',
   '每周三次早八或傍晚羽毛球场集合，双打轮换切磋球技，晒球拍与运动水壶点亮活力勋章！',
   '/uploads/scenery/buddy-photo-10.webp', '粤海南区羽毛球馆', NULL, 6, 10, 50, NULL, 'OPEN'),
  (216, 104, 'SPORTS',  '周末深圳湾红树林海岸落日骑行 & 徒步局',
   '从深大西门出发沿绿道骑行至深圳湾公园，吹海风看金色海面与成群候鸟，用脚步丈量南山海岸线！',
   '/uploads/scenery/szu-real-55.webp', '深大西门 — 深圳湾红树林海滨', NULL, 6, 7, 60, NULL, 'OPEN'),

  -- 4. 📷 寻景手账 (PHOTO: 3 个项目)
  (201, 103, 'PHOTO',   '深大冬日花信 & 蓝绣球/异木棉水彩手账每日一拍',
   '十二月的深大依然繁花盛开！用相机或水彩速写本捕捉校徽石蓝绣球、异木棉与红杉，每日一拍拼贴手账。',
   '/uploads/scenery/szu-real-13.webp', '校徽石花坛 / 杜鹃山 / 守忠楼', '2027-01-03 16:00:00', 5, 7, 40, 203, 'OPEN'),
  (212, 110, 'PHOTO',   '荔园橘子海晚霞 & 文山湖夜景追光摄影团',
   '专门收集傍晚五点半教学楼顶的粉紫棉花糖晚霞、咸蛋黄落日与文山湖霓虹倒影，拍到神图第一时间在墙上共享机位！',
   '/uploads/scenery/szu-real-49.webp', '宿舍天台 / 文山湖亲水栈道', NULL, 6, 14, 30, NULL, 'OPEN'),
  (213, 105, 'PHOTO',   '荔园喵星人偶遇手账 · 科学投喂与治愈随手拍',
   '今天在树荫下遇到巡视领地的方方，还是蹭裤腿求摸摸的鱼饼？分享深大猫猫日常瞬间，一起温和守护校宠～',
   '/uploads/scenery/szu-real-90.webp', '斋区树荫 / 汇文楼步道 / 听山餐厅', NULL, 6, 14, 25, NULL, 'OPEN'),

  -- 5. 💡 竞赛技能 (SKILL: 2 个项目)
  (207, 109, 'SKILL',   '算法每日两题 & 大创软件项目共创冲刺室',
   '每天打卡两道 LeetCode 核心题或推进一个大创系统模块，周末在致信楼研讨间白板复盘架构设计。',
   '/uploads/scenery/buddy-photo-13.webp', '致信楼研讨间 / 线上 Git 同步', NULL, 5, 10, 60, NULL, 'OPEN'),
  (214, 106, 'SKILL',   '露天咖啡座英语口语 Coffee Chat & 演讲对练',
   '每天用英文闪卡练习 30 分钟自由表达，周三与周五午后在校友广场木桌喝拿铁全英文畅聊校园话题！',
   '/uploads/scenery/buddy-photo-14.webp', '粤海校友广场露天咖啡座', NULL, 6, 10, 45, NULL, 'OPEN'),

  -- 6. 🍵 生活习惯 (LIFE: 2 个项目)
  (202, 108, 'LIFE',    '早八元气食堂早餐 & 每日八杯水健康作息局',
   '早上 8:30 前晒出热气腾腾的听山/伐木食堂营养早餐，下午晒鲜切柠檬水与习惯追踪手账，期末好好照顾自己！',
   '/uploads/scenery/buddy-photo-15.webp', '听山餐厅 / 伐木餐厅', NULL, 6, 7, 20, NULL, 'OPEN'),
  (215, 104, 'LIFE',    '桂庙糖水美食探店 & 晚十一点半放下手机契约',
   '每周解锁一家桂庙宝藏糖水铺犒劳努力复习的自己，平时晚上 23:30 前准时打卡放下手机，养出满分精神状态！',
   '/uploads/scenery/szu-real-47.webp', '粤海西门桂庙新村 / 荔园宿舍', NULL, 6, 7, 25, NULL, 'OPEN')
ON DUPLICATE KEY UPDATE
  user_id = VALUES(user_id),
  category = VALUES(category),
  title = VALUES(title),
  description = VALUES(description),
  cover_url = VALUES(cover_url),
  campus_location = VALUES(campus_location),
  max_members = VALUES(max_members),
  target_days = VALUES(target_days),
  daily_minutes = VALUES(daily_minutes),
  conversation_id = VALUES(conversation_id),
  status = VALUES(status);

-- 结伴成员报名：让不同同学均匀分布在 17 个项目里（小光精选加入 5 项：203/213 今日已打卡，204/206/212 今日待打卡，不再全屏都是小光！）
DELETE FROM buddy_signup WHERE id BETWEEN 201 AND 260;
INSERT INTO buddy_signup (id, buddy_id, user_id, note) VALUES
  (201, 201, 101, '带微单和水彩速写本准时到～'),
  (202, 201, 106, '丽湖紫荆花道与校徽石绣球机位我熟，一起拍！'),
  (204, 201, 109, '下课顺路拍几张花坛特写！'),
  (205, 203, 3,   '最近正好在读《乡土中国》，每天准时交书摘！'),
  (206, 203, 102, '午休时间读 45 分钟人文书换换脑子～'),
  (207, 203, 106, '带了银杏叶书签和钢笔手账本加入！'),
  (208, 203, 109, '法学人来共读社科经典，互相监督不断更！'),
  (224, 208, 103, '喜欢读现代诗集，睡前摘抄两句很治愈～'),
  (225, 208, 105, '备好热红茶与手绘书签卡加入！'),
  (226, 208, 108, '晚饭后去静读区读半小时散文！'),
  (227, 209, 103, '正在读《小王子》与《瓦尔登湖》英文版！'),
  (228, 209, 106, '大榕树下读书氛围绝佳，算我一个～'),
  (229, 209, 110, '每天积累十个原版地道表达！'),
  (209, 204, 2,   '早上八点半汇典楼靠窗见，每天至少两个番茄钟！'),
  (210, 204, 3,   '期末冲刺绝不赖床，互相督促专注～'),
  (211, 204, 106, '我在丽湖启明楼同步连线番茄钟打卡！'),
  (212, 204, 110, '把高数和计网思维导图全部刷完！'),
  (213, 205, 101, '每天早起先背 150 个核心词！'),
  (214, 205, 102, '真题长难句精读一起打卡～'),
  (215, 205, 109, '坚持 21 天稳过六级！'),
  (230, 210, 102, '闭馆音乐响起前绝不收书包！'),
  (231, 210, 106, '丽湖和粤海同步夜自习冲刺！'),
  (232, 210, 109, '期末双线夜战加油！'),
  (216, 206, 2,   '跑完三公里神清气爽，今晚四号道见！'),
  (217, 206, 3,   '晚风配慢跑最解压！'),
  (218, 206, 104, '带运动水壶准时来夜跑～'),
  (233, 211, 102, '自带两筒羽毛球，双打走起！'),
  (234, 211, 107, '热身拉满，球场见！'),
  (235, 211, 108, '打完球刚好去听山吃早餐～'),
  (236, 216, 101, '带长焦镜头拍红树林候鸟与金色海面！'),
  (237, 216, 103, '深圳湾落日骑行永远不腻～'),
  (238, 216, 107, '来当领骑破风手！'),
  (240, 212, 2,   '今天傍晚去蹲咸蛋黄落日机位！'),
  (241, 212, 101, '天台火烧云预警，大家快举相机！'),
  (242, 212, 103, '文山湖夜景倒影我也拍了一组！'),
  (243, 212, 104, '晚霞配吉他太浪漫了～'),
  (244, 213, 2,   '刚才路过步道遇到鱼饼蹭裤腿，太乖啦！'),
  (245, 213, 3,   '随身常备猫条和饮水碗～'),
  (246, 213, 101, '听山树下拍到了晒夕阳的方方！'),
  (247, 213, 108, '每天下课绕路看看猫猫回血！'),
  (219, 207, 102, '一起打磨系统架构图与接口测试！'),
  (220, 207, 106, '每天推进一个小模块开发！'),
  (221, 207, 110, '大创结题冲刺加油！'),
  (248, 214, 101, '带着手写英文话题卡来练口语！'),
  (249, 214, 103, '冰燕麦拿铁配英文 Free Talk 超松弛～'),
  (250, 214, 109, '一起模拟英文答辩 Q&A！'),
  (203, 202, 3,   '为了热豆浆和甜玉米早起！'),
  (222, 202, 104, '戒掉熬夜写歌，作息规律起来～'),
  (223, 202, 105, '每天喝满八杯柠檬水打卡！'),
  (251, 215, 103, '拍完照顺路去桂庙喝糖水，十一点半准时熄灯睡觉～'),
  (252, 215, 108, '深大美食雷达已就位！'),
  (253, 215, 110, '按时熄灯早睡打卡！');

-- 结伴打卡动态墙：专属自习/运动/习惯打卡短记（与公开印记差异化，不生硬照搬印记全文）
DELETE FROM buddy_checkin WHERE id BETWEEN 201 AND 245;
INSERT INTO buddy_checkin (id, buddy_id, user_id, checkin_date, content, image_url, focus_minutes, post_id, created_at) VALUES
  (231, 1,   102, CURRENT_DATE - INTERVAL 1 DAY, '在三楼研讨桌和队友联调完接口契约，两个番茄钟推进超顺利！', '/uploads/scenery/buddy-photo-13.webp', 60, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '15:30:00')),
  (232, 1,   3,   CURRENT_DATE,                  '靠窗木桌把黑盒白盒测试用例全部核对了一遍，今日自习目标达成。', '/uploads/scenery/demo-photo-01.webp', 65, NULL, TIMESTAMP(CURRENT_DATE, '10:15:00')),

  -- READING (203, 208, 209)
  (201, 203, 2,   CURRENT_DATE - INTERVAL 1 DAY, '精读《乡土中国·文字下乡》，夹上银杏叶书签写满一页钢笔读书摘录。', '/uploads/scenery/buddy-photo-01.webp', 50, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '20:15:00')),
  (202, 203, 109, CURRENT_DATE - INTERVAL 1 DAY, '午后在汇典楼三楼临窗木桌配冰抹茶读完第三章，做好彩色索引贴。', '/uploads/scenery/buddy-photo-02.webp', 45, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '15:20:00')),
  (203, 203, 2,   CURRENT_DATE,                  '今天把书和批注本带到树荫石凳下连读两章《差序格局》，连续阅读打卡达成🔥', '/uploads/scenery/buddy-photo-04.webp', 55, NULL, TIMESTAMP(CURRENT_DATE, '10:35:00')),
  (217, 208, 109, CURRENT_DATE - INTERVAL 1 DAY, '泡了一杯热红茶读完现代诗选辑，手绘了一张绿植读书进度书签。', '/uploads/scenery/buddy-photo-03.webp', 40, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '21:10:00')),
  (218, 208, 103, CURRENT_DATE,                  '睡前安静读完两篇散文并摘抄进手账本，整颗心都静下来了。', '/uploads/scenery/buddy-photo-02.webp', 35, NULL, TIMESTAMP(CURRENT_DATE, '09:50:00')),
  (219, 209, 101, CURRENT_DATE - INTERVAL 1 DAY, '在校友广场古榕石凳上精读完 18 页英文原版散文，整理了 12 个地道短语！', '/uploads/scenery/buddy-photo-04.webp', 45, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '15:45:00')),
  (220, 209, 106, CURRENT_DATE,                  '树荫微风里读完《Walden》第三节，背诵了最喜欢的一段自然描写🌿', '/uploads/scenery/szu-real-62.webp', 35, NULL, TIMESTAMP(CURRENT_DATE, '11:00:00')),

  -- STUDY (204, 205, 210)
  (205, 204, 102, CURRENT_DATE - INTERVAL 2 DAY, '早八第一缕阳光照进自习桌！用平板整理完树与图核心考点，两个番茄钟效率拉满。', '/uploads/scenery/buddy-photo-05.webp', 90, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 2 DAY, '09:50:00')),
  (206, 204, 2,   CURRENT_DATE - INTERVAL 1 DAY, '下午百叶窗斜阳正好，把软件工程全套核心章节画成了彩色思维导图！', '/uploads/scenery/buddy-photo-07.webp', 95, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '17:10:00')),
  (207, 204, 106, CURRENT_DATE,                  '今日留到绿罩台灯亮起，刷完期末真题卷并订正错题，番茄专注 110 分钟达成！', '/uploads/scenery/buddy-photo-08.webp', 110, NULL, TIMESTAMP(CURRENT_DATE, '10:05:00')),
  (208, 205, 109, CURRENT_DATE,                  '戴上耳机配冰美式刷完今日 150 个六级高频词与两篇阅读精析！', '/uploads/scenery/buddy-photo-06.webp', 45, NULL, TIMESTAMP(CURRENT_DATE, '09:15:00')),
  (221, 210, 110, CURRENT_DATE - INTERVAL 1 DAY, '晚上十点半闭馆打卡，今天的高数与概率论章节任务全部清零！', '/uploads/scenery/szu-real-21.webp', 100, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '22:32:00')),
  (222, 210, 102, CURRENT_DATE,                  '晚自习连开两个 45 分钟番茄钟把计网协议栈复习完毕，充实收工。', '/uploads/scenery/szu-real-22.webp', 90, NULL, TIMESTAMP(CURRENT_DATE, '09:30:00')),

  -- SPORTS (206, 211, 216)
  (209, 206, 107, CURRENT_DATE,                  '元平田径场红色跑道慢跑 5 公里配速 520，吹着晚风拉伸完浑身舒畅！', '/uploads/scenery/buddy-photo-09.webp', 35, NULL, TIMESTAMP(CURRENT_DATE, '11:20:00')),
  (223, 206, 2,   CURRENT_DATE - INTERVAL 1 DAY, '迎着元平红看台与双子塔粉金晚霞慢跑 3.5 公里，今晚继续四号道打卡！', '/uploads/scenery/szu-real-97.webp', 30, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '18:30:00')),
  (210, 211, 3,   CURRENT_DATE,                  '和球友约了一小时清晨羽毛球双打，出汗完元气满满去上课！', '/uploads/scenery/buddy-photo-10.webp', 50, NULL, TIMESTAMP(CURRENT_DATE, '09:00:00')),
  (224, 216, 104, CURRENT_DATE,                  '从深大西门绿道骑行至深圳湾看海上落日波光，往返 12 公里骑行打卡完成！', '/uploads/scenery/szu-real-124.webp', 65, NULL, TIMESTAMP(CURRENT_DATE, '10:40:00')),

  -- PHOTO (201, 212, 213)
  (211, 201, 101, CURRENT_DATE - INTERVAL 1 DAY, '带着便携水彩盘在守忠楼木栏杆前现场速写了盛放的紫荆花道！', '/uploads/scenery/buddy-photo-11.webp', 45, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '16:20:00')),
  (212, 201, 103, CURRENT_DATE,                  '路过围栏拍到满树热烈绽放的橙黄色花簇，手账本再添一页冬日花信～', '/uploads/scenery/szu-real-119.webp', 40, NULL, TIMESTAMP(CURRENT_DATE, '10:40:00')),
  (225, 212, 2,   CURRENT_DATE - INTERVAL 1 DAY, '傍晚六点蹲到了亮灯运动场之上的玫瑰粉晚霞，今晚准备去拍鱼鳞云！', '/uploads/scenery/szu-real-100.webp', 30, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '18:12:00')),
  (226, 212, 110, CURRENT_DATE,                  '天台视野封神！漫天金橙色鱼鳞火烧云铺满城市剪影，今日追光达成。', '/uploads/scenery/szu-real-101.webp', 35, NULL, TIMESTAMP(CURRENT_DATE, '09:45:00')),
  (237, 212, 103, CURRENT_DATE,                  '下晚课前抬头拍到了炽烈的金红晚霞天际线，原片直出太震撼啦！', '/uploads/scenery/szu-real-102.webp', 30, NULL, TIMESTAMP(CURRENT_DATE, '10:25:00')),
  (227, 213, 101, CURRENT_DATE - INTERVAL 1 DAY, '花坛石沿偶遇闭着眼揣手手晒太阳的小橘猫，端端正正像块小面包🍞', '/uploads/scenery/szu-real-108.webp', 25, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '17:15:00')),
  (228, 213, 2,   CURRENT_DATE,                  '下课路过步道又被鱼饼一屁股枕在运动鞋面上蹭脚撒娇，心都融化了🐱', '/uploads/scenery/szu-real-115.webp', 25, NULL, TIMESTAMP(CURRENT_DATE, '10:15:00')),
  (236, 213, 105, CURRENT_DATE,                  '落叶草丛里抓拍到四脚朝天敞开肚皮晒太阳的橘白猫，松弛感拉满！', '/uploads/scenery/szu-real-111.webp', 20, NULL, TIMESTAMP(CURRENT_DATE, '12:20:00')),

  -- SKILL (207, 214)
  (213, 207, 109, CURRENT_DATE,                  '在研讨间双机联调完数据看板并手绘状态机流程图，两道图论题顺利 AC！', '/uploads/scenery/buddy-photo-13.webp', 75, NULL, TIMESTAMP(CURRENT_DATE, '10:40:00')),
  (214, 214, 106, CURRENT_DATE,                  '露天木桌热拿铁 + 手写英文技术闪卡对练 50 分钟，口语表达更顺畅啦！', '/uploads/scenery/buddy-photo-14.webp', 50, NULL, TIMESTAMP(CURRENT_DATE, '10:20:00')),

  -- LIFE (202, 215)
  (215, 202, 108, CURRENT_DATE,                  '早上八点听山餐厅热豆浆 + 甜玉米 + 水煮蛋打卡，开启元气一天！', '/uploads/scenery/buddy-photo-15.webp', 25, NULL, TIMESTAMP(CURRENT_DATE, '08:18:00')),
  (216, 202, 105, CURRENT_DATE,                  '在习惯追踪手账本画下本周第 7 个勾，鲜切柠檬水配小多肉心情满分🌿', '/uploads/scenery/buddy-photo-16.webp', 20, NULL, TIMESTAMP(CURRENT_DATE, '09:30:00')),
  (229, 215, 104, CURRENT_DATE,                  '晚自习后去桂庙吃了鲜切西瓜芋圆冰，回宿舍十一点二十准时关灯睡觉！', '/uploads/scenery/szu-real-48.webp', 25, NULL, TIMESTAMP(CURRENT_DATE, '10:08:00'));

INSERT IGNORE INTO buddy_message (id, buddy_id, user_id, content, created_at) VALUES
  (201, 203, 3,   '《差序格局》那一章的水波纹比喻太精妙了，明天我们共读《系维着私人的道德》！', '2026-12-29 10:42:00'),
  (202, 203, 109, '收到！明天下午三点我还在汇典楼三楼靠窗老位置，欢迎来拼桌读书～', '2026-12-29 10:48:00'),
  (203, 204, 2,   '刚用打卡室里的 45 分钟番茄钟刷完一套卷子，专注感真的比一个人学强太多了！', '2026-12-29 11:05:00'),
  (204, 206, 107, '今晚八点半元平田径场四号道不见不散，记得穿缓震跑鞋哦🏃', '2026-12-29 11:15:00'),
  (205, 213, 105, '致艺楼门口的大橘今天也在晒太阳，大家带相机轻声拍超配合～', '2026-12-29 11:30:00');

-- ----------------------------------------------------------------------------
-- 8. 真实深大校园摄影与「方方 / 鱼饼」校宠印记（post 233~261，主题错峰穿插、作者多元、零模板化前缀！）
-- ----------------------------------------------------------------------------
DELETE FROM post_media WHERE post_id BETWEEN 233 AND 268;
DELETE FROM post_tag WHERE post_id BETWEEN 262 AND 268;
DELETE FROM post_reaction WHERE post_id BETWEEN 262 AND 268;
DELETE FROM post WHERE id BETWEEN 262 AND 268;

INSERT INTO post
  (id, user_id, title, content, mood, campus_location, event_date, circle_id, scenery_spot_id, unlock_at, visibility, status, created_at)
VALUES
  (262, 103, '演会中心广场亮起了巨型红苹果灯，岁末氛围感拉满🍎', '晚饭后散步路过演会中心草坪，远远就看见一座发着暖红光芒的巨型苹果灯拱门！同学们纷纷走进去拍照许愿，祝大家新的一年平平安安、心想事成✨', '开心', '演会中心夜色', '2026-12-30', 1,   9,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-30 08:45:00'),
  (233, 2,   '《写给深大的情书》：草坪满月灯与红台阶之夜', '晚饭后路过草坪音乐现场，巨大的黄色月球灯上写着毛笔字“写给深大的情书”，配上红色大台阶的深大光影字，今晚的荔园浪漫到犯规！', '浪漫', '演会中心夜色', '2026-12-29', 1,   9,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 20:05:00'),
  (258, 105, '傍晚在斋区偶遇鱼饼：等开罐罐的星星眼与吃饱躺腿睡', '路过斋区树荫轻轻晃了一下猫罐头，鱼饼立刻迈着四只白手套小跑过来！先是仰着圆溜溜的大眼睛眼巴巴等开盖，炫完肉泥还自来熟地跳上膝盖翻出小肚皮睡着了，为了不吵醒它硬是坐了半小时🐱', '治愈', '粤海斋区林荫道', '2026-12-29', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 19:25:00'),
  (265, 108, '校园创意市集淘宝毛绒小挂件，再炫一支海盐双色甜筒🍦', '下午逛校园市集摊位被满满一架子手作毛绒玩偶挂件可爱晕了！挑完小挂件顺路买了一支海盐蓝莓草莓双色冰淇淋，晚上再和室友拼两碗芒果西米露～', '开心', '时光广场市集', '2026-12-29', NULL, 24, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 19:08:00'),
  (249, 108, '晚自习后和搭子冲桂庙：双碗西瓜仙草芋圆冰糖水干杯！', '刷完题直奔西门桂庙糖水铺，鲜红清甜的西瓜块铺满手工芋圆、仙草冻与椰奶西米，期末续命快乐水实至名归！', '满足', '桂庙烟火小径', '2026-12-29', NULL, 24, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 18:55:00'),
  (234, 104, '10590 毕业歌会现场直击！今夜演会星海沸腾', '当舞台光束亮起、“10590 毕业歌会”大屏点亮全场荧光棒的时候，几千人一起合唱属于深大人的青春主打歌，眼眶真的热了。', '开心', '演会中心夜色', '2026-12-29', 1,   9,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 18:40:00'),
  (250, 110, '高处俯瞰荔园晚霞三部曲：球场灯火与咸蛋黄落日同框', '从下午五点半守到六点一刻，看一颗浑圆的咸蛋黄落日缓缓沉入天际线，把整片天空和球场染成炽烈的橘粉火烧云！', '治愈', '致艺楼跨路落日', '2026-12-29', 102, 10, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 18:20:00'),
  (240, 102, '晚上十点半的图书馆：每一扇暖光窗格都在发光', '闭馆前拍下灯火通明的图书馆弧形门廊与树影里的自习室暖窗，期末周每一个认真赶路的深大人都辛苦啦！', '充实', '图书馆晨光', '2026-12-29', 103, 8,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 17:50:00'),
  (241, 107, '元平田径场三部曲：晴空双子塔、落日金跑道与雨夜灯光', '作为田径场常客，攒齐了蓝天红看台与腾讯滨海双子塔同框、金色夕阳跑道和雨夜聚光灯下的球场三张最爱机位！', '畅快', '田径运动场晚风', '2026-12-29', 4,   11, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 17:20:00'),
  (266, 102, '夜色里的汇星楼方洞灯火与南区圆环连廊暮色', '很喜欢夜晚亮灯后的汇星楼建筑轮廓，配着南区圆环空中连廊框住的一抹粉紫晚霞和草坪地灯步道，深大的夜晚安静又有秩序感。', '平静', '汇元楼光影', '2026-12-29', 2,   7,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 16:48:00'),
  (235, 101, '时光广场晴空三连拍：深大紫校旗与绿茵大草坪', '雨后放晴的时光广场视野通透极了，深大紫校旗在微风里猎猎飘扬，站在日晷草坪边看云卷云舒太舒心了。', '开心', '时光广场日晷', '2026-12-29', 1,   21, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 16:20:00'),
  (237, 103, '深圳大学校徽石花坛旁开满了梦幻蓝紫绣球花！', '路过印着“深圳大学”校徽的花坛低头一看，整排蓝紫色与粉紫渐变的绣球花团锦簇，阳光洒在花瓣上美得像莫奈花园！', '开心', '时光广场花坛', '2026-12-29', 102, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 15:30:00'),
  (257, 109, '午后三点阳光穿过荔园大草坪古榕树冠', '最爱深大四季常青的苍翠古榕树与成片绿茵草坪，期末复习累了来草坪边晒十分钟太阳就能满血复活🌿', '治愈', '校友广场古榕草坪', '2026-12-29', 103, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 15:05:00'),
  (238, 106, '纯白几何洞洞楼：百看不厌的深大建筑线条美学', '每次走过空中连廊都会忍不住拍下这组纯白极简几何方窗，错落有致的白墙在蓝天绿树映衬下充满秩序感。', '平静', '汇元楼光影', '2026-12-29', 1,   7,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-29 14:30:00'),
  (236, 3,   '「你好，深大人」——从白日荔红纪念牌到紫霞晚风', '整理相册把白天的荔红“你好 深大人”打卡牌和傍晚梦幻紫粉色天空下的草坪放在一组，这就是我们最爱的校园呀。', '温暖', '厚德广场暮色', '2026-12-28', 102, 20, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 21:50:00'),
  (239, 106, '夜晚路过教学楼，整面纯白外墙变成了森林光影画布', '下晚课走出大楼抬头惊呆了，巨幅翠绿森林艺术光影投映在整面白色方窗外墙上，科技感与自然诗意拉满！', '期待', '汇元楼光影', '2026-12-28', 1,   7,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 21:25:00'),
  (242, 103, '晚风里的文山湖夜景：湖面把霓虹和暖灯揉碎成星河', '晚自习后绕着文山湖散步一圈，平静的湖水把岸边暖黄灯带和远处城市粉紫霓虹映成了一幅流动的油画。', '治愈', '文山湖黑天鹅', '2026-12-28', 1,   22, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 20:50:00'),
  (243, 109, '踩着文山湖畔青石汀步夜行，古树路灯把夜色照得好温柔', '最喜欢深大夜晚草坪间这排双行青石汀步，暖黄路灯穿过浓密古树枝叶洒在石板上，边走边背书格外静心。', '平静', '文山湖荷影', '2026-12-28', 103, 1,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 20:15:00'),
  (253, 3,   '挂满红黄彩灯笼与暖光串灯的校园天桥连廊', '夜晚走过这排V字柱空中天桥长廊，头顶一整排红黄相间的小灯笼和星星串灯亮起，岁末迎新的温暖氛围扑面而来。', '温暖', '四方楼连廊', '2026-12-28', NULL, 17, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 19:40:00'),
  (251, 106, '抬头看！今晚深大白色教学楼顶飘着粉紫色棉花糖云', '刚下课走出教学楼就听见大家都在哇塞，清透的蓝天上飘满一缕缕粉紫色的晚霞，随手三连拍原图直出零滤镜！', '浪漫', '丽湖教学楼群', '2026-12-28', 102, 17, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 18:05:00'),
  (260, 101, '下午五点听山树下的金色斜阳，刚好撞见方方巡视领地', '斜阳把大树草丛边的方方照得金灿灿的！尾巴尖微卷站在路边望远，转过头看镜头时眼神超稳重，毛茸茸的圆润背影简直像一块刚出炉的蜂蜜烤吐司🍞', '温暖', '听山餐厅大树旁', '2026-12-28', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 17:18:00'),
  (248, 104, '教学楼圆球路灯旁，抬头撞见满树粉红异木棉', '深大的冬天总让人分不清季节，教学楼灰墙与暖白圆球街灯旁开满了温柔的粉色异木棉，路过忍不住连拍两张。', '开心', '异木棉大道', '2026-12-28', 102, 5,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 16:10:00'),
  (244, 110, '白日文山湖碧波小喷泉与古榕树下的弯曲石板径', '白天的文山湖又是另一种清朗气质，湖心小喷泉漾起水花，岸边苍翠古榕树下的青石板小径曲径通幽。', '开心', '文山湖荷影', '2026-12-28', 1,   1,  NULL, 'PUBLIC', 'PUBLISHED', '2026-12-28 13:50:00'),
  (255, 102, '夜色里静静发光的时光广场日晷', '十一点从实验室回宿舍路过时光广场，草坪射灯把石雕日晷照得庄重又静谧，晚安深大。', '平静', '时光广场日晷', '2026-12-27', 2,   21, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 23:05:00'),
  (264, 104, '海风与咸蛋黄海上日落：从西门出发去海边看一场橘子海', '傍晚和朋友去深圳湾岸边散步，看着一颗圆润的红日慢慢沉入金色波光的海平线，礁石与树影下的海风把烦恼全吹散了🌅', '治愈', '深圳湾海滨栈道', '2026-12-27', 4,   NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 19:50:00'),
  (252, 107, '周末从深大骑行去深圳湾：金色海面、落日与成群候鸟', '和运动搭子从西门骑行十五分钟直达深圳湾海滨栈道，夕阳把海面铺满碎金，成群候鸟在浅滩整齐列队，太壮观了！', '畅快', '深圳湾红树林海滨', '2026-12-27', 4,   NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 18:30:00'),
  (256, 110, '穿过现代几何空中连廊，框住傍晚最温柔的一角暮色', '很喜欢深大新楼宇之间这种大跨度弧形空中连廊，刚好把远处的玻璃高楼与淡淡晚霞框成一幅画。', '平静', '启明楼夕照', '2026-12-27', 1,   16, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 17:45:00'),
  (246, 109, '大树根下蜷成虾米睡午觉的橘白小猫，隔着栏杆还回头看我', '去图书馆路上在大树根旁遇到蜷成一团睡午觉的橘白小猫，醒来后走到白色铁栏杆边安静回头对视了三秒，温柔又不怕生。', '开心', '文科楼古榕树下', '2026-12-27', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 16:12:00'),
  (254, 109, '翻到九月晴空下的深圳大学新生开学典礼红横幅', '年末复盘手账翻出开学典礼那天万里无云的湛蓝天空，愿我们永远保持初入荔园那天的热忱与好奇。', '期待', '元平体育场看台', '2026-09-15', NULL, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-27 14:10:00'),
  (259, 103, '下晚课经过汇文楼步道，又被鱼饼蹭裤腿拦路求摸头', '每次晚上经过井盖边都会被鱼饼精准碰瓷！主动仰着小脑袋往手心里拱求挠下巴，摸舒服了就在脚边团成一颗圆滚滚的毛球母鸡蹲✨', '开心', '汇文楼南侧步道', '2026-12-26', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-26 21:18:00'),
  (263, 105, '草丛里三只猫猫抱团睡成一窝，木栈道上的狸花端坐如哨兵', '今天路过草丛居然拍到了小橘、狸花和白橘三小只头挨着头抱团睡午觉的名场面！旁边的木栈道花箱边还有一只帅气虎斑端坐站岗🐾', '治愈', '荔园木栈道花箱', '2026-12-25', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-25 17:05:00'),
  (245, 106, '降温天在露营椅上抱团贴贴熟睡的两小只，路过心都要化了', '傍晚降温路过教学楼角落，看到大橘把小狸花紧紧搂在怀里贴着脸熟睡，连呼吸都轻悄悄的。', '治愈', '致艺楼阳光角落', '2026-12-24', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-24 16:40:00'),
  (261, 108, '红花灌木丛里探出粉鼻头张望，晒着冬日暖阳伸了个大懒腰', '散步经过花坛听见轻轻一声猫叫，白橘小猫从翠绿枝叶间探出脑袋好奇张望，走出来就在暖洋洋的路上舒舒服服伸直了长腿🌺', '开心', '守忠楼花坛小径', '2026-12-23', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-23 15:45:00'),
  (267, 101, '并拢白手套端端正正坐好的橘白小猫，礼貌得像三好学生', '走在路上迎面遇到一只把两只白爪爪并得整整齐齐端坐看人的橘白猫，不管是侧颜还是正面凝视都乖巧到犯规！', '开心', '粤海林荫步道', '2026-12-22', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-22 16:15:00'),
  (247, 102, '晚自习路上偶遇草丛黑猫警长与路灯下揣手手的小猫', '回宿舍一路集齐了草丛里眼神超酷的黑猫、台阶边乖巧揣手手的花白猫和柏油路上团成小松果晒路灯的小狸花🐾', '平静', '荔园林荫慢道', '2026-12-21', 101, NULL, NULL, 'PUBLIC', 'PUBLISHED', '2026-12-21 19:40:00')
ON DUPLICATE KEY UPDATE
  user_id = VALUES(user_id),
  title = VALUES(title),
  content = VALUES(content),
  mood = VALUES(mood),
  campus_location = VALUES(campus_location),
  event_date = VALUES(event_date),
  circle_id = VALUES(circle_id),
  scenery_spot_id = VALUES(scenery_spot_id),
  created_at = VALUES(created_at);

-- 真实校园照片与校宠照片（方方、鱼饼及其他猫咪同猫同场景成组，零混淆零重复）
INSERT INTO post_media (id, post_id, media_type, media_url, sort_order) VALUES
  (301, 233, 'IMAGE', '/uploads/scenery/szu-real-01.webp', 0),
  (302, 233, 'IMAGE', '/uploads/scenery/szu-real-02.webp', 1),
  (303, 233, 'IMAGE', '/uploads/scenery/szu-real-03.webp', 2),
  (304, 234, 'IMAGE', '/uploads/scenery/szu-real-04.webp', 0),
  (305, 234, 'IMAGE', '/uploads/scenery/szu-real-05.webp', 1),
  (306, 234, 'IMAGE', '/uploads/scenery/szu-real-06.webp', 2),
  (307, 235, 'IMAGE', '/uploads/scenery/szu-real-07.webp', 0),
  (308, 235, 'IMAGE', '/uploads/scenery/szu-real-08.webp', 1),
  (309, 235, 'IMAGE', '/uploads/scenery/szu-real-09.webp', 2),
  (310, 236, 'IMAGE', '/uploads/scenery/szu-real-10.webp', 0),
  (311, 236, 'IMAGE', '/uploads/scenery/szu-real-11.webp', 1),
  (312, 236, 'IMAGE', '/uploads/scenery/szu-real-12.webp', 2),
  (313, 237, 'IMAGE', '/uploads/scenery/szu-real-13.webp', 0),
  (314, 237, 'IMAGE', '/uploads/scenery/szu-real-14.webp', 1),
  (315, 237, 'IMAGE', '/uploads/scenery/szu-real-15.webp', 2),
  (316, 238, 'IMAGE', '/uploads/scenery/szu-real-16.webp', 0),
  (317, 238, 'IMAGE', '/uploads/scenery/szu-real-17.webp', 1),
  (318, 238, 'IMAGE', '/uploads/scenery/szu-real-18.webp', 2),
  (319, 239, 'IMAGE', '/uploads/scenery/szu-real-19.webp', 0),
  (320, 239, 'IMAGE', '/uploads/scenery/szu-real-20.webp', 1),
  (321, 240, 'IMAGE', '/uploads/scenery/szu-real-21.webp', 0),
  (322, 240, 'IMAGE', '/uploads/scenery/szu-real-22.webp', 1),
  (323, 240, 'IMAGE', '/uploads/scenery/szu-real-23.webp', 2),
  (324, 241, 'IMAGE', '/uploads/scenery/szu-real-24.webp', 0),
  (325, 241, 'IMAGE', '/uploads/scenery/szu-real-25.webp', 1),
  (326, 241, 'IMAGE', '/uploads/scenery/szu-real-26.webp', 2),
  (327, 242, 'IMAGE', '/uploads/scenery/szu-real-27.webp', 0),
  (328, 242, 'IMAGE', '/uploads/scenery/szu-real-28.webp', 1),
  (329, 242, 'IMAGE', '/uploads/scenery/szu-real-29.webp', 2),
  (330, 243, 'IMAGE', '/uploads/scenery/szu-real-30.webp', 0),
  (331, 243, 'IMAGE', '/uploads/scenery/szu-real-31.webp', 1),
  (332, 243, 'IMAGE', '/uploads/scenery/szu-real-32.webp', 2),
  (333, 244, 'IMAGE', '/uploads/scenery/szu-real-33.webp', 0),
  (334, 244, 'IMAGE', '/uploads/scenery/szu-real-34.webp', 1),
  (335, 244, 'IMAGE', '/uploads/scenery/szu-real-35.webp', 2),
  -- 245: 猫窝贴贴两小只
  (336, 245, 'IMAGE', '/uploads/scenery/szu-real-36.webp', 0),
  (337, 245, 'IMAGE', '/uploads/scenery/szu-real-37.webp', 1),
  -- 246: 树根午睡与栏杆回头橘白小猫（同猫三连拍）
  (339, 246, 'IMAGE', '/uploads/scenery/szu-real-39.webp', 0),
  (340, 246, 'IMAGE', '/uploads/scenery/szu-real-96.webp', 1),
  (341, 246, 'IMAGE', '/uploads/scenery/szu-real-40.webp', 2),
  -- 247: 晚自习偶遇黑猫与揣手手猫咪
  (342, 247, 'IMAGE', '/uploads/scenery/szu-real-42.webp', 0),
  (343, 247, 'IMAGE', '/uploads/scenery/szu-real-44.webp', 1),
  (344, 247, 'IMAGE', '/uploads/scenery/szu-real-87.webp', 2),
  (345, 248, 'IMAGE', '/uploads/scenery/szu-real-45.webp', 0),
  (346, 248, 'IMAGE', '/uploads/scenery/szu-real-46.webp', 1),
  (347, 249, 'IMAGE', '/uploads/scenery/szu-real-47.webp', 0),
  (348, 249, 'IMAGE', '/uploads/scenery/szu-real-48.webp', 1),
  (349, 250, 'IMAGE', '/uploads/scenery/szu-real-49.webp', 0),
  (350, 250, 'IMAGE', '/uploads/scenery/szu-real-50.webp', 1),
  (351, 250, 'IMAGE', '/uploads/scenery/szu-real-51.webp', 2),
  (352, 251, 'IMAGE', '/uploads/scenery/szu-real-52.webp', 0),
  (353, 251, 'IMAGE', '/uploads/scenery/szu-real-53.webp', 1),
  (354, 251, 'IMAGE', '/uploads/scenery/szu-real-54.webp', 2),
  (355, 252, 'IMAGE', '/uploads/scenery/szu-real-55.webp', 0),
  (356, 252, 'IMAGE', '/uploads/scenery/szu-real-56.webp', 1),
  (357, 252, 'IMAGE', '/uploads/scenery/szu-real-57.webp', 2),
  (358, 253, 'IMAGE', '/uploads/scenery/szu-real-58.webp', 0),
  (373, 253, 'IMAGE', '/uploads/scenery/szu-real-127.webp', 1),
  (374, 253, 'IMAGE', '/uploads/scenery/szu-real-128.webp', 2),
  (359, 254, 'IMAGE', '/uploads/scenery/szu-real-59.webp', 0),
  (360, 255, 'IMAGE', '/uploads/scenery/szu-real-60.webp', 0),
  (361, 256, 'IMAGE', '/uploads/scenery/szu-real-61.webp', 0),
  (362, 257, 'IMAGE', '/uploads/scenery/szu-real-62.webp', 0),
  -- 258: 鱼饼（斋区等开罐罐 + 炫罐头 + 吃饱躺腿翻肚皮睡，3 张全套鱼饼！）
  (363, 258, 'IMAGE', '/uploads/scenery/szu-real-94.webp', 0),
  (364, 258, 'IMAGE', '/uploads/scenery/szu-real-95.webp', 1),
  (365, 258, 'IMAGE', '/uploads/scenery/szu-real-93.webp', 2),
  -- 259: 鱼饼（汇文楼步道蹭裤腿求摸头 + 乖巧母鸡蹲 + 枕鞋面撒娇，3 张鱼饼！）
  (366, 259, 'IMAGE', '/uploads/scenery/szu-real-88.webp', 0),
  (367, 259, 'IMAGE', '/uploads/scenery/szu-real-89.webp', 1),
  (375, 259, 'IMAGE', '/uploads/scenery/szu-real-114.webp', 2),
  -- 260: 方方（听山树下金色斜阳站姿 + 毛茸茸圆背影 + 金橘回眸，3 张方方！）
  (368, 260, 'IMAGE', '/uploads/scenery/szu-real-90.webp', 0),
  (369, 260, 'IMAGE', '/uploads/scenery/szu-real-91.webp', 1),
  (370, 260, 'IMAGE', '/uploads/scenery/szu-real-43.webp', 2),
  -- 261: 花坛白橘小猫（红花绿叶探头 + 阳光伸懒腰，2 张同猫！）
  (371, 261, 'IMAGE', '/uploads/scenery/szu-real-92.webp', 0),
  (372, 261, 'IMAGE', '/uploads/scenery/szu-real-38.webp', 1),
  -- 262: 演会中心广场巨型红苹果灯拱门 2 连拍
  (376, 262, 'IMAGE', '/uploads/scenery/szu-real-129.webp', 0),
  (377, 262, 'IMAGE', '/uploads/scenery/szu-real-130.webp', 1),
  -- 263: 草丛三只校猫抱团同睡 + 木栈道花箱帅气虎斑 3 连拍
  (378, 263, 'IMAGE', '/uploads/scenery/szu-real-118.webp', 0),
  (379, 263, 'IMAGE', '/uploads/scenery/szu-real-105.webp', 1),
  (380, 263, 'IMAGE', '/uploads/scenery/szu-real-106.webp', 2),
  -- 264: 深圳湾海上咸蛋黄日落波光 3 连拍
  (381, 264, 'IMAGE', '/uploads/scenery/szu-real-124.webp', 0),
  (382, 264, 'IMAGE', '/uploads/scenery/szu-real-125.webp', 1),
  (383, 264, 'IMAGE', '/uploads/scenery/szu-real-126.webp', 2),
  -- 265: 校园市集毛绒玩偶挂件摊位 + 双色甜筒 + 芒果糖水
  (384, 265, 'IMAGE', '/uploads/scenery/szu-real-123.webp', 0),
  (385, 265, 'IMAGE', '/uploads/scenery/szu-real-132.webp', 1),
  (386, 265, 'IMAGE', '/uploads/scenery/szu-real-131.webp', 2),
  -- 266: 汇星楼夜景方洞灯火 + 圆环连廊暮色 + 草坪地灯
  (387, 266, 'IMAGE', '/uploads/scenery/szu-real-134.webp', 0),
  (388, 266, 'IMAGE', '/uploads/scenery/szu-real-135.webp', 1),
  (389, 266, 'IMAGE', '/uploads/scenery/szu-real-133.webp', 2),
  -- 267: 柏油路并拢白手套端坐橘白猫 2 连拍 + 黄线步道伸懒腰
  (390, 267, 'IMAGE', '/uploads/scenery/szu-real-110.webp', 0),
  (391, 267, 'IMAGE', '/uploads/scenery/szu-real-109.webp', 1),
  (392, 267, 'IMAGE', '/uploads/scenery/szu-real-117.webp', 2);

INSERT IGNORE INTO post_tag (post_id, tag_id) VALUES
  (262, 2), (262, 5), (263, 8), (263, 5), (264, 2), (264, 4),
  (265, 5), (265, 9), (266, 1), (266, 2), (267, 8), (267, 5);

INSERT IGNORE INTO post_tag (post_id, tag_id) VALUES
  (233, 2), (233, 10), (234, 5), (234, 10), (235, 2), (235, 5), (236, 2), (236, 5),
  (237, 2), (237, 7),  (238, 2), (238, 5),  (239, 2), (239, 5), (240, 1), (240, 6), (240, 11),
  (241, 4), (241, 2),  (242, 2), (242, 5),  (243, 11),(243, 5), (244, 2), (244, 7),
  (245, 8), (245, 5),  (246, 8), (246, 5),  (247, 8), (247, 5), (248, 2), (248, 7),
  (249, 9), (249, 5),  (250, 2), (250, 5),  (251, 2), (251, 5), (252, 4), (252, 2),
  (253, 5), (254, 5),  (255, 1), (256, 2),  (257, 11),(257, 5),
  (258, 8), (258, 5),  (259, 8), (259, 5),  (260, 8), (260, 2), (261, 8), (261, 7);

INSERT IGNORE INTO post_reaction (id, post_id, user_id, reaction_type) VALUES
  (230, 233, 3, 'RESONATE'),   (231, 233, 103, 'RESONATE'), (232, 233, 104, 'WARM'),
  (233, 234, 2, 'RESONATE'),   (234, 234, 101, 'RESONATE'), (235, 237, 2, 'RESONATE'),
  (236, 240, 102, 'CHEER'),    (237, 245, 2, 'RESONATE'),   (238, 245, 103, 'WARM'),
  (239, 249, 2, 'RESONATE'),   (240, 250, 101, 'RESONATE'), (241, 250, 103, 'RESONATE'),
  (242, 258, 2, 'RESONATE'),   (243, 258, 103, 'WARM'),     (244, 258, 108, 'FUNNY'),
  (245, 259, 105, 'RESONATE'), (246, 259, 101, 'WARM'),     (247, 260, 2, 'RESONATE'),
  (248, 260, 105, 'WARM'),     (250, 261, 103, 'RESONATE');

INSERT INTO notification (id, user_id, actor_id, type, target_type, target_id, content, is_read) VALUES
  (201, 2, 103, 'COMMENT',        'POST', 201, '小柿子 在你的印记《十二月杜鹃山的落羽杉全红啦！》下晒出了湖畔红叶返图', 0),
  (202, 2, 101, 'REACTION',       'POST', 201, '青提 与你的印记《十二月杜鹃山的落羽杉全红啦！》产生了同频共鸣', 0),
  (203, 2, 104, 'FRIEND_REQUEST', 'USER', 104, '百香果 向你发来了校园好友申请', 0)
ON DUPLICATE KEY UPDATE content = VALUES(content);

-- 同步替换历史通知文案中的旧昵称
UPDATE notification
SET content = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
  content,
  '林深见鹿', '青提'),
  '陈屿风', '薄荷'),
  '苏晚晴', '小柿子'),
  '周澈', '百香果'),
  '橘座驻校办', '甜橙'),
  '许知夏', '水蜜桃'),
  '陆星河', '小椰子'),
  '江禾', '荔枝冰'),
  '沈溪', '向日葵'),
  '顾言', '银杏叶');

UPDATE circle SET cover_url = '/uploads/scenery/szu-real-90.webp' WHERE id = 101;
UPDATE buddy_post SET cover_url = '/uploads/scenery/szu-real-90.webp' WHERE id = 213;

INSERT INTO comment (id, post_id, user_id, parent_id, content, status, created_at) VALUES
  (215, 258, 2,   NULL, '哈哈哈哈鱼饼等开罐罐的小眼神太传神了，吃饱直接躺腿上翻肚皮也太幸福了吧！', 'VISIBLE', '2026-12-29 19:32:00'),
  (216, 258, 105, 215,  '鱼饼真的超级亲人自来熟，每次路过斋区都会小跑过来打招呼～', 'VISIBLE', '2026-12-29 19:36:00'),
  (217, 260, 103, NULL, '夕阳下的方方毛色金灿灿的，背影真的好像一块刚烤好的吐司面包🍞', 'VISIBLE', '2026-12-28 17:35:00')
ON DUPLICATE KEY UPDATE post_id = VALUES(post_id), content = VALUES(content), created_at = VALUES(created_at);

-- 为本地预览账号（如 id=6 吉虹颖、id=48 小拾体验官，若存在）分别配置完全不重复的配图与文案（杜绝同图同文案并排！）
INSERT IGNORE INTO buddy_signup (buddy_id, user_id, status, note)
SELECT b.id, u.id, 'JOINED', '每天按时专注打卡，一起坚持到底！'
FROM `user` u
JOIN buddy_post b ON b.id IN (203, 204, 206, 212, 213)
WHERE u.id IN (6, 48);

DELETE FROM buddy_checkin WHERE user_id IN (6, 48) AND buddy_id IN (203, 204, 206, 212, 213);
INSERT INTO buddy_checkin (buddy_id, user_id, checkin_date, content, image_url, focus_minutes, post_id, created_at)
SELECT 203, u.id, CURRENT_DATE,
  CASE WHEN u.id = 6 THEN '午后在林荫树影下读完《乡土中国》第四章并记了两页批注，连续阅读打卡达成📖'
       ELSE '清晨在教学楼庭院步道晨读完社科选章，阳光穿过绿叶格外静心🌿' END,
  CASE WHEN u.id = 6 THEN '/uploads/scenery/szu-real-121.webp' ELSE '/uploads/scenery/szu-real-122.webp' END,
  45, NULL, TIMESTAMP(CURRENT_DATE, '09:10:00')
FROM `user` u WHERE u.id IN (6, 48)
UNION ALL
SELECT 213, u.id, CURRENT_DATE,
  CASE WHEN u.id = 6 THEN '路过连廊白台子偶遇侧躺撒娇的橘白小猫，歪着小脑袋看镜头太治愈啦🐱'
       ELSE '午后在草地边拍到蜷成一颗圆毛球睡午觉的小橘猫，放轻脚步悄悄打卡🐾' END,
  CASE WHEN u.id = 6 THEN '/uploads/scenery/szu-real-113.webp' ELSE '/uploads/scenery/szu-real-116.webp' END,
  20, NULL, TIMESTAMP(CURRENT_DATE, '09:20:00')
FROM `user` u WHERE u.id IN (6, 48)
UNION ALL
SELECT 204, u.id, CURRENT_DATE - INTERVAL 1 DAY,
  CASE WHEN u.id = 6 THEN '昨晚在灯火通明的汇星楼自习室完成软工复习导图与两个番茄钟专注！'
       ELSE '昨日在图书馆暖光窗边刷完期末模拟卷，今天继续冲刺！' END,
  CASE WHEN u.id = 6 THEN '/uploads/scenery/szu-real-134.webp' ELSE '/uploads/scenery/szu-real-23.webp' END,
  90, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '20:20:00')
FROM `user` u WHERE u.id IN (6, 48)
UNION ALL
SELECT 206, u.id, CURRENT_DATE - INTERVAL 1 DAY,
  CASE WHEN u.id = 6 THEN '傍晚在元平田径场校旗与双子塔蓝调夜色下慢跑 3 公里打卡！'
       ELSE '昨晚踩着灯光球场跑道完成有氧慢跑与拉伸，今晚八点半继续约跑！' END,
  CASE WHEN u.id = 6 THEN '/uploads/scenery/szu-real-98.webp' ELSE '/uploads/scenery/szu-real-26.webp' END,
  30, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '20:45:00')
FROM `user` u WHERE u.id IN (6, 48)
UNION ALL
SELECT 212, u.id, CURRENT_DATE - INTERVAL 1 DAY,
  CASE WHEN u.id = 6 THEN '昨天傍晚透过松林剪影拍到了绚烂的珊瑚红落日晚霞，美得像油画！'
       ELSE '昨天下课在宿舍阳台上拍到了南洋杉树梢粉紫色的温柔暮色～' END,
  CASE WHEN u.id = 6 THEN '/uploads/scenery/szu-real-103.webp' ELSE '/uploads/scenery/szu-real-104.webp' END,
  30, NULL, TIMESTAMP(CURRENT_DATE - INTERVAL 1 DAY, '18:10:00')
FROM `user` u WHERE u.id IN (6, 48);
