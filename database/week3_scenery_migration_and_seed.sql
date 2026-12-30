-- ============================================================================
-- Moment Sync (拾光同频) 第三周数据库增量迁移与初始化脚本
-- 适用版本：MySQL 8.0+
-- 功能范围：校园风物集章册（20 处深大粤海/丽湖点位）、共享风物墙、实拍明信片工坊、想去心愿
-- 执行说明：可直接对现有第二周数据库执行（幂等建表 + ON DUPLICATE KEY UPDATE）
-- ============================================================================

-- 建表和初始化后执行 database/migrate_week3_scenery_references.sql。已初始化的第三周库只需执行该外键迁移。
SET NAMES utf8mb4;
USE moment_sync;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. 校园风物点位表（粤海 12 处 + 丽湖 8 处）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scenery_spot (
    id                  BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    code                VARCHAR(32)   NOT NULL COMMENT '唯一编码，如 SZU-YH-01',
    name                VARCHAR(64)   NOT NULL COMMENT '风物点位名称',
    campus              VARCHAR(16)   NOT NULL COMMENT '校区：YUEHAI / LIHU',
    location_hint       VARCHAR(128)  NOT NULL COMMENT '具体楼栋/路段提示',
    category            VARCHAR(24)   NOT NULL COMMENT '分类：FLORA / ARCHITECTURE / LIFESTYLE',
    bloom_months_json   JSON          NOT NULL COMMENT '最佳赏期月份数组，如 [12, 1, 2]',
    stamp_label         VARCHAR(16)   NOT NULL COMMENT '复古邮政日戳文字（1-2字）',
    map_x               DECIMAL(5,2)  NOT NULL COMMENT '3:4手账地图横坐标百分比(0-100)',
    map_y               DECIMAL(5,2)  NOT NULL COMMENT '3:4手账地图纵坐标百分比(0-100)',
    cover_url           VARCHAR(255)  NOT NULL DEFAULT '' COMMENT '手绘邮票封面图URL',
    description         VARCHAR(255)  NOT NULL COMMENT '风物简介',
    photo_tip           VARCHAR(255)  NOT NULL DEFAULT '' COMMENT '推荐拍照机位与时间',
    fallback_quotes_json JSON         NOT NULL COMMENT '拾光助手本地兜底寄语(3句JSON数组)',
    is_featured         TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '是否首页/当季精选推荐',
    sort_order          INT           NOT NULL DEFAULT 0 COMMENT '排序权重（升序）',
    created_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_scenery_spot_code (code),
    KEY idx_scenery_spot_campus_sort (campus, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='深大校园风物点位表';

-- ----------------------------------------------------------------------------
-- 2. 用户风物集章点亮记录表（每人每点位唯一，支持幂等点亮）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scenery_stamp (
    id                BIGINT      NOT NULL AUTO_INCREMENT,
    user_id           BIGINT      NOT NULL COMMENT '用户ID',
    spot_id           BIGINT      NOT NULL COMMENT '风物点位ID',
    first_post_id     BIGINT      NULL     COMMENT '首次点亮关联的印记ID',
    first_postcard_id BIGINT      NULL     COMMENT '首次点亮关联的明信片ID',
    stamped_at        DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '首次点亮时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_scenery_stamp_user_spot (user_id, spot_id),
    KEY idx_scenery_stamp_spot (spot_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户风物集章记录表';

-- ----------------------------------------------------------------------------
-- 3. 风物“想去”心愿与花期订阅表（联动同频约拍搭子）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scenery_wish (
    id           BIGINT      NOT NULL AUTO_INCREMENT,
    user_id      BIGINT      NOT NULL COMMENT '用户ID',
    spot_id      BIGINT      NOT NULL COMMENT '风物点位ID',
    target_month TINYINT     NULL     COMMENT '期望打卡月份(1-12，可空)',
    notified     TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '当月是否已发站内提醒',
    created_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_scenery_wish_user_spot (user_id, spot_id),
    KEY idx_scenery_wish_spot_month (spot_id, target_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='风物想去心愿与花期提醒表';

-- ----------------------------------------------------------------------------
-- 4. 实拍明信片作品表（支持个人收藏、点位明信片廊展示与聊天室寄送）
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scenery_postcard (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    user_id       BIGINT       NOT NULL COMMENT '创作者用户ID',
    spot_id       BIGINT       NOT NULL COMMENT '关联风物点位ID',
    image_url     VARCHAR(255) NOT NULL COMMENT 'Canvas合成导出后的明信片图片URL',
    blessing_text VARCHAR(160) NOT NULL DEFAULT '' COMMENT '明信片寄语',
    template_code VARCHAR(32)  NOT NULL DEFAULT 'VERTICAL_STAMP_34' COMMENT '模板编码',
    visibility    VARCHAR(16)  NOT NULL DEFAULT 'PUBLIC' COMMENT '可见范围：PUBLIC / PRIVATE',
    status        VARCHAR(16)  NOT NULL DEFAULT 'PENDING' COMMENT '审核状态：PENDING / APPROVED / OFFLINE',
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_scenery_postcard_spot_vis (spot_id, visibility, created_at),
    KEY idx_scenery_postcard_user (user_id, created_at),
    KEY idx_scenery_postcard_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='校园实拍明信片作品表';

-- ----------------------------------------------------------------------------
-- 5. 现有 post 表增量字段（自动幂等检查，无需手动取消注释，重复执行不报错）
--    说明：关联后，点位“同频图墙”直接复用现有 post 列表与三级可见性守卫
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS upgrade_week3_scenery_schema;
DELIMITER $$
CREATE PROCEDURE upgrade_week3_scenery_schema()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'post'
          AND COLUMN_NAME = 'scenery_spot_id'
    ) THEN
        ALTER TABLE post ADD COLUMN scenery_spot_id BIGINT NULL COMMENT '关联校园风物点位ID';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'post'
          AND INDEX_NAME = 'idx_post_scenery_spot'
    ) THEN
        ALTER TABLE post ADD KEY idx_post_scenery_spot (scenery_spot_id, created_at);
    END IF;
END$$
DELIMITER ;
CALL upgrade_week3_scenery_schema();
DROP PROCEDURE IF EXISTS upgrade_week3_scenery_schema;

-- 说明：现有 schema.sql 中 chat_message.message_type 已为 VARCHAR(20)，无需改表即可直接存入 'POSTCARD'。

-- ----------------------------------------------------------------------------
-- 6. 初始化 32 处深大风物点位种子数据（粤海 18 处 + 丽湖 14 处）
-- ----------------------------------------------------------------------------
INSERT INTO scenery_spot (
    code, name, campus, location_hint, category, bloom_months_json,
    stamp_label, map_x, map_y, cover_url, description, photo_tip,
    fallback_quotes_json, is_featured, sort_order
) VALUES
-- ==================== 粤海校区（12 处） ====================
(
    'SZU-YH-01', '文山湖荷影', 'YUEHAI', '上文山湖亲水栈道', 'FLORA',
    JSON_ARRAY(6, 7, 8), '荷韵', 41.00, 65.00, '/uploads/scenery/szu-yh-01.webp',
    '夏日文山湖满池青荷，微风拂过湖面泛起清凉涟漪。',
    '上午 8:00-10:00 在亲水栈道低机位拍摄荷叶露珠与湖面倒影。',
    JSON_ARRAY('文山湖的风一吹，夏天的暑气就散了一半。', '替你留住一朵文山湖清晨刚舒展的荷。', '湖面起风时，连备考的心情都慢了下来。'),
    1, 10
),
(
    'SZU-YH-02', '至月岭荔枝林', 'YUEHAI', '西北片荔枝林小径', 'FLORA',
    JSON_ARRAY(3, 4, 6, 7), '荔红', 31.00, 38.00, '/uploads/scenery/szu-yh-02.webp',
    '荔园最具代表性的古荔林，春日细花点点、六月丹荔满枝。',
    '晴天午后林荫小径逆光仰拍，六月下旬可拍红荔挂枝特写。',
    JSON_ARRAY('荔园的夏天，是从枝头第一颗微红开始的。', '穿过至月岭的树荫，把六月的甜寄给你。', '每一阵掠过荔枝林的风，都藏着深大的夏天。'),
    1, 20
),
(
    'SZU-YH-03', '杜鹃山落羽杉', 'YUEHAI', '杜鹃山坡与湖畔', 'FLORA',
    JSON_ARRAY(12, 1, 2), '杉红', 55.00, 64.00, '/uploads/scenery/szu-yh-03.webp',
    '十二月冬季限定焦糖红杉，倒映在湖畔构成深大独有的冬日油画。',
    '12 月傍晚 16:30 侧逆光拍摄，红杉色彩最饱和通透。',
    JSON_ARRAY('十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。', '把这一抹焦糖色的暖阳，夹进你的岁末手账。', '落羽杉倒映在水里，像一封写给十二月的慢信。'),
    1, 30
),
(
    'SZU-YH-04', '汇星楼三角梅', 'YUEHAI', '汇星楼与理工楼连廊', 'FLORA',
    JSON_ARRAY(11, 12, 1, 2, 3), '梅瀑', 45.00, 36.00, '/uploads/scenery/szu-yh-04.webp',
    '秋冬至早春热烈垂落的三角梅花瀑，映衬白色现代教学楼格外明亮。',
    '站在台阶下方仰拍花瀑与白色建筑线条，阴天也出片。',
    JSON_ARRAY('汇星楼转角的三角梅，总在最忙的学期末热烈盛开。', '下课路过一片花瀑，顺手把好心情打包寄给你。', '冬天里的深大，连台阶都开满亮堂堂的花。'),
    1, 40
),
(
    'SZU-YH-05', '异木棉大道', 'YUEHAI', '校友广场至中心主干道', 'FLORA',
    JSON_ARRAY(10, 11, 12, 1), '粉云', 58.00, 49.00, '/uploads/scenery/szu-yh-05.webp',
    '秋冬盛放的美丽异木棉，抬头便是漫天温柔粉云。',
    '晴天以蓝天为底仰拍枝头花簇，或抓拍落花瞬间。',
    JSON_ARRAY('抬头撞见满树粉云，原来深圳的秋天这么温柔。', '异木棉大道风起时，想和你一起慢慢走完这段路。', '把十一月最柔软的粉色天空，折成明信片送你。'),
    1, 50
),
(
    'SZU-YH-06', '北门木棉', 'YUEHAI', '立功门与深南大道交界', 'FLORA',
    JSON_ARRAY(2, 3, 4), '木棉', 39.00, 14.00, '/uploads/scenery/szu-yh-06.webp',
    '早春高大枝头盛开的炽烈木棉花，是荔园春天的第一声问候。',
    '2-3 月晴天上午长焦仰拍红花与蓝天对比。',
    JSON_ARRAY('北门木棉开红的时候，新学期的好运气也该到了。', '英雄花映着蓝天，愿你这一程热烈又坦荡。', '路过北门抬头看一眼红花，春天就在头顶。'),
    0, 60
),
(
    'SZU-YH-07', '汇元楼光影', 'YUEHAI', '汇元楼（行政楼）前广场', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '汇元', 45.00, 34.00, '/uploads/scenery/szu-yh-07.webp',
    '粤海校区标志性中轴建筑，午后阳光会在外立面切出极具张力的几何光影。',
    '15:30-17:00 在正前方中轴线对称构图拍摄。',
    JSON_ARRAY('下午四点的光落在汇元楼墙面，像给青春画了道金边。', '走过无数次的中轴线，每一次抬头都有新的光影。', '愿你在荔园的日子，像今日晴空一样明亮笃定。'),
    0, 70
),
(
    'SZU-YH-08', '图书馆晨光', 'YUEHAI', '汇典楼 / 汇智楼外立面', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '书声', 72.00, 46.00, '/uploads/scenery/szu-yh-08.webp',
    '清晨第一缕阳光与夜晚闭馆灯火交织，记录无数深大人的专注时刻。',
    '清晨 8 点前拍通透晨光，或 22 点闭馆前拍暖黄落地窗。',
    JSON_ARRAY('清晨八点的图书馆阳光，照亮过我们最认真的模样。', '闭馆音乐响起前的晚风，是最踏实的陪伴。', '翻过一页书，也存下一段属于深大的安静时光。'),
    0, 80
),
(
    'SZU-YH-09', '演会中心夜色', 'YUEHAI', '演会中心广场', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '剧场', 26.00, 46.00, '/uploads/scenery/szu-yh-09.webp',
    '承载晚会、音乐会与毕业典礼的集体记忆地标。',
    '傍晚蓝调时刻或演出散场后拍场馆暖光与人群剪影。',
    JSON_ARRAY('散场后的晚风和掌声，是大学夜里最闪亮的记忆。', '灯光亮起时，我们都在同一片青春里热烈鼓掌。', '把演会中心那一晚的星光，寄给以后回看的我们。'),
    0, 90
),
(
    'SZU-YH-10', '致艺楼跨路落日', 'YUEHAI', '南区天桥与致艺楼走廊', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '落日', 84.00, 58.00, '/uploads/scenery/szu-yh-10.webp',
    '横跨白石路的落日观景位，傍晚可同时收录晚霞与城市车流灯河。',
    '17:40-18:20 在南区天桥面向西侧抓拍橘色落日。',
    JSON_ARRAY('站在南区天桥看白石路车灯亮起，一天的疲惫都被晚霞接住了。', '课间偶遇的橘子海落日，忍不住想立刻分享给你。', '桥上是晚风，桥下是人间烟火，都是深大的日常。'),
    0, 100
),
(
    'SZU-YH-11', '田径运动场晚风', 'YUEHAI', '东北角田径运动场看台', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '晚风', 64.00, 19.00, '/uploads/scenery/szu-yh-11.webp',
    '开阔的红色塑胶跑道与蓝天晚霞，是深大夜跑与散步的治愈据点。',
    '黄昏在西看台高处俯拍跑道弧线与粉紫色晚霞。',
    JSON_ARRAY('跑完最后两百米抬头看天，晚霞刚好奖励了所有坚持。', '操场的风最懂心事，吹过一圈就轻快了许多。', '下次黄昏，一起去田径场散步吹晚风吧。'),
    0, 110
),
(
    'SZU-YH-12', '听山餐厅夜灯', 'YUEHAI', '听山 / 荔山餐厅外林荫', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '烟火', 56.00, 75.00, '/uploads/scenery/szu-yh-12.webp',
    '夜幕降临后的暖黄灯火与三两好友谈笑，最能代表荔园日常烟火气。',
    '晚饭后在餐厅门廊外拍暖色灯光与树影。',
    JSON_ARRAY('晚自习后的一盏食堂暖灯，是校园里最温柔的归处。', '冒着热气的晚餐和好友的笑声，抵过所有忙碌。', '记住这一刻的烟火气，以后回想起来一定很暖。'),
    0, 120
),

-- ==================== 丽湖校区（8 处） ====================
(
    'SZU-LH-01', '丽湖蓝花楹', 'LIHU', '丽湖湖畔林荫路', 'FLORA',
    JSON_ARRAY(4, 5), '蓝楹', 44.00, 43.00, '/uploads/scenery/szu-lh-01.webp',
    '春夏之交盛放的蓝紫色花海，是丽湖校区最浪漫的年度之约。',
    '4 月下旬至 5 月初上午顺光拍摄，紫色花穗与绿草坪层次最佳。',
    JSON_ARRAY('五月的丽湖下了一场蓝紫色的花雨，真想拉你来看。', '蓝花楹开在风里，把整个初夏都染成了梦的颜色。', '约定明年五月，再去丽湖树下拍一张合影。'),
    1, 130
),
(
    'SZU-LH-02', '洗星湾睡莲', 'LIHU', '洗星湾中央水系亲水台', 'FLORA',
    JSON_ARRAY(5, 6, 7, 8), '莲影', 54.00, 49.00, '/uploads/scenery/szu-lh-02.webp',
    '丽湖中央水系清幽开阔，盛夏睡莲浮于水面、倒映云影天光。',
    '上午 9 点前花朵初绽时靠近水面平拍。',
    JSON_ARRAY('洗星湾的水面很静，一朵睡莲就撑起了一整个夏天。', '路过湖畔停步三分钟，把这份清凉和宁静寄给你。', '愿你的日常如洗星湾的水光，清澈且从容。'),
    1, 140
),
(
    'SZU-LH-03', '黄金风铃木', 'LIHU', '丽湖南段花道与桥畔', 'FLORA',
    JSON_ARRAY(2, 3, 4), '风铃', 38.00, 63.00, '/uploads/scenery/szu-lh-03.webp',
    '春日满树明黄花球随风轻摇，为丽湖铺上一层明媚春色。',
    '3 月花期沿步道纵深构图，拍出满屏暖黄色调。',
    JSON_ARRAY('满树金黄撞进眼帘，丽湖的春天从来不让人失望。', '寄你一枝明媚的风铃木，愿这周一路晴朗。', '春风摇响花铃，所有期待都在悄悄发芽。'),
    0, 150
),
(
    'SZU-LH-04', '启明楼夕照', 'LIHU', '启明楼（图书馆）外廊', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '启明', 68.00, 36.00, '/uploads/scenery/szu-lh-04.webp',
    '现代感十足的丽湖图书馆，黄昏时分玻璃幕墙会折射整片金色晚霞。',
    '傍晚 17:30-18:10 在西侧阶梯或广场拍建筑金光倒影。',
    JSON_ARRAY('夕阳给启明楼镀上金边时，连赶 DDL 的傍晚都变温柔了。', '在丽湖图书馆看过的落日，是青春里最安静的勋章。', '把这片窗外金色晚霞，送给同样在努力的你。'),
    1, 160
),
(
    'SZU-LH-05', '四方楼连廊', 'LIHU', '四方楼教学建筑群连廊', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '连廊', 78.00, 54.00, '/uploads/scenery/szu-lh-05.webp',
    '利落的现代混凝土与玻璃连廊，随手一拍都是清爽的校园几何画报。',
    '晴天午后利用连廊纵深和栏杆投影拍人物背影或空镜。',
    JSON_ARRAY('光影穿过四方楼连廊，把平淡的周三切成了电影画面。', '走在清爽的建筑线条里，忽然觉得校园本身就是艺术馆。', '停在转角拍下这道光，愿你也常遇微小惊喜。'),
    0, 170
),
(
    'SZU-LH-06', '惟品门初见', 'LIHU', '惟品门主入口广场', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '惟品', 24.00, 57.00, '/uploads/scenery/szu-lh-06.webp',
    '丽湖校区最具代表性的校门地标，见证每一次出发与归来。',
    '晴天上午顺光拍校门全景与蓝天白云。',
    JSON_ARRAY('从惟品门出发的每一天，都在写下新的丽湖故事。', '门口的风吹过四季，见证了我们的初见与成长。', '寄一张惟品门的晴天给你，欢迎常回来看看。'),
    0, 180
),
(
    'SZU-LH-07', '生态体育园步道', 'LIHU', '北部山坡生态绿道', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '山风', 58.00, 17.00, '/uploads/scenery/szu-lh-07.webp',
    '依山而建的环坡绿道，林木葱郁，适合清晨散步或登高远眺丽湖。',
    '清晨或雨后放晴时沿蜿蜒步道拍林间光束。',
    JSON_ARRAY('沿着北部山坡绿道走一圈，满眼青翠最能治愈焦虑。', '把山林清晨的草木香，装进这张手账明信片。', '偶有忙碌，也别忘了去山风里给自己放个假。'),
    0, 190
),
(
    'SZU-LH-08', '厚德广场暮色', 'LIHU', '南部厚德广场大草坪', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '暮色', 54.00, 78.00, '/uploads/scenery/szu-lh-08.webp',
    '丽湖南部开阔草坪广场，傍晚吹风看天色渐变为深蓝最为惬意。',
    '日落后 15 分钟蓝调时刻拍开阔草坪与远处建筑灯火。',
    JSON_ARRAY('傍晚坐在厚德广场看天色变蓝，时间仿佛在这里放慢了。', '草坪上有晚风和谈笑，这就是大学最舒服的时刻。', '愿我们永远保有一份在广场看日落的松弛感。'),
    0, 200
),
(
    'SZU-YH-13', '时光广场日晷', 'YUEHAI', '时光广场中央草坪', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '日晷', 48.00, 42.00, '/uploads/scenery/szu-yh-13.webp',
    '矗立在时光广场草坪中央的石雕日晷，指针随日影流转，定格一代代深大人的青春刻度。',
    '晴天上午 10:00 或下午 16:00 贴近草坪低角度仰拍日晷圆环与蓝天棕榈。',
    JSON_ARRAY('日晷的影子走得很慢，足够我们把大学读成一首长诗。', '在时光广场停一停，把此刻的晴空校准成重逢的坐标。', '阳光穿过石环的瞬间，替你记下了今天最亮的一束光。'),
    1, 122
),
(
    'SZU-YH-14', '文山湖黑天鹅', 'YUEHAI', '下文山湖柳岸与石拱桥畔', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '鹅影', 35.00, 72.00, '/uploads/scenery/szu-yh-14.webp',
    '悠然游弋在文山湖碧波间的黑天鹅家族，是荔园学子课间最爱驻足偶遇的校宠明星。',
    '清晨或傍晚顺光在岸边石阶蹲拍天鹅划开金色水波的涟漪。',
    JSON_ARRAY('文山湖的黑天鹅从不赶时间，路过的人也跟着松了一口气。', '湖面漾开一圈涟漪，那是荔园寄给傍晚的温柔来信。', '今天在湖边遇见了天鹅，顺手把这份好运气分你一半。'),
    1, 124
),
(
    'SZU-YH-15', '汇紫楼凤凰木', 'YUEHAI', '汇紫楼至南区林荫步道', 'FLORA',
    JSON_ARRAY(5, 6, 7), '凰火', 66.00, 56.00, '/uploads/scenery/szu-yh-15.webp',
    '盛夏毕业季如火如荼盛放的凤凰花冠，红花绿羽映着白墙，写满热烈的青春告别与启程。',
    '5 月下旬至 6 月晴天在二楼连廊平视拍摄火红花冠与白墙交织。',
    JSON_ARRAY('凤凰花开红的时候，荔园的风里全是不舍与滚烫的祝福。', '把一树炽烈的盛夏折进信封，祝你奔赴下一场山海。', '汇紫楼前的红花又开了，愿我们每一次出发都像此刻滚烫。'),
    1, 125
),
(
    'SZU-YH-16', '桂庙烟火小径', 'YUEHAI', '粤海西门桂庙新村林荫街口', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '桂香', 25.00, 76.00, '/uploads/scenery/szu-yh-16.webp',
    '紧邻粤海西门的青春美食街巷，糖水铺、煲仔饭与夜晚暖黄招牌串联起最鲜活的深大味觉记忆。',
    '傍晚蓝调时刻在榕树街口抓拍暖色招牌灯火与结伴觅食的人群。',
    JSON_ARRAY('桂庙街口亮起暖灯的时候，一天的课业就有了最踏实的犒赏。', '一碗热糖水配晚风，是只有深大人懂的深夜治愈密码。', '榕树下的烟火小巷不长，却装得下我们四年的欢声笑语。'),
    0, 126
),
(
    'SZU-YH-17', '校友广场晴鸽', 'YUEHAI', '校友广场阳光台阶与钟亭咖啡座', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '晴鸽', 53.00, 46.00, '/uploads/scenery/szu-yh-17.webp',
    '阳光洒满宽阔石阶，成群白鸽在广场起落觅食，伴着露天咖啡香构成最具松弛感的午后角落。',
    '午后 15:00 连拍白鸽掠过白色廊柱与晴空的动态瞬间。',
    JSON_ARRAY('白鸽扑棱棱飞过校友广场，把平淡的下午拍成了电影开场。', '点一杯冰美式坐在台阶晒太阳，连风都在替今天打满分。', '愿你的心情像广场起飞的白鸽，轻盈、自由、向着晴空。'),
    0, 127
),
(
    'SZU-YH-18', '南区石榴花廊', 'YUEHAI', '南区致理楼与致真楼庭院连廊', 'FLORA',
    JSON_ARRAY(4, 5, 6), '榴夏', 80.00, 71.00, '/uploads/scenery/szu-yh-18.webp',
    '南区现代理工院落里的珊瑚红石榴花，点缀在几何白墙与玻璃连廊间，明艳而静谧。',
    '晴天午后利用白色连廊框景构图，突出一枝珊瑚红花与几何阴影。',
    JSON_ARRAY('实验楼转角的一朵石榴花，悄悄点亮了写满公式的午后。', '白墙上的光影一寸寸移动，初夏在南区庭院里开了花。', '寄你一抹珊瑚色的初夏晴光，愿科研与日常皆有回甘。'),
    0, 128
),
(
    'SZU-LH-09', '至快体育场晚霞', 'LIHU', '丽湖至快体育场看台与跑道', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '流霞', 31.00, 46.00, '/uploads/scenery/szu-lh-09.webp',
    '背靠青山的开阔体育场，日落时漫天玫瑰金流霞铺满跑道，是丽湖夜跑与看云的绝佳机位。',
    '17:45-18:20 在看台最高排广角收录远山剪影、跑道与漫天晚霞。',
    JSON_ARRAY('丽湖群山托住落日的那一刻，操场上所有奔跑都有了回响。', '晚霞把跑道染成温柔的橘粉，真想邀你并肩走完这一圈。', '把至快体育场傍晚六点的风，夹进今晚寄给你的信里。'),
    1, 210
),
(
    'SZU-LH-10', '守忠楼紫荆花道', 'LIHU', '守忠楼至文科群楼林荫大道', 'FLORA',
    JSON_ARRAY(11, 12, 1, 2), '紫荆', 62.00, 27.00, '/uploads/scenery/szu-lh-10.webp',
    '南国冬日暖阳下成排绽放的红花紫荆，紫粉花瓣随风铺落步道，为书卷气的文科楼群添上浪漫色彩。',
    '12 月至 1 月晴天上午沿行道树低角度延伸拍摄花海长廊。',
    JSON_ARRAY('北方飘雪的十二月，守忠楼外的紫荆花正开得满树温柔。', '踩着零星落花去上课的早晨，连空气里都是暖冬的甜味。', '拾一片紫荆花瓣做书签，替你留住丽湖冬天的阳光。'),
    1, 220
),
(
    'SZU-LH-11', '大沙河畔芦苇道', 'LIHU', '丽湖东侧大沙河生态木栈道', 'FLORA',
    JSON_ARRAY(10, 11, 12, 1), '芦雪', 67.00, 71.00, '/uploads/scenery/szu-lh-11.webp',
    '秋冬时节大沙河畔成片摇曳的银白芦苇荡，夕阳斜照下穗浪翻金，宛若藏在校园边的自然诗篇。',
    '16:30-17:30 逆光拍摄芦苇穗毛发光质感与木栈道延伸感。',
    JSON_ARRAY('大沙河边的芦苇白了头，风一吹就摇出满河碎金般的夕阳。', '沿着河畔木栈道慢慢走，所有纷杂思绪都被水声抚平了。', '寄你一束逆光里的秋芦飞雪，愿岁末平安、万事顺遂。'),
    1, 230
),
(
    'SZU-LH-12', '明律楼天井竹影', 'LIHU', '明律楼（法商学部）中庭天井', 'ARCHITECTURE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '竹韵', 75.00, 44.00, '/uploads/scenery/szu-lh-12.webp',
    '极简素白建筑围合出的静谧中庭，修竹挺拔直指晴空，午后竹叶清影在石砖上随风作画。',
    '晴天 14:00-16:00 拍摄白色几何墙面上的竹影留白构图。',
    JSON_ARRAY('明律楼天井里的一方晴空与竹影，是繁忙课表里的留白诗。', '风过中庭竹叶轻响，像极了自习室里翻动书页的声音。', '愿你既有奔赴远方的锋芒，也有静看一院竹影的清欢。'),
    0, 240
),
(
    'SZU-LH-13', '伐木餐厅湖畔露台', 'LIHU', '伐木餐厅二楼临水木栈露台', 'LIFESTYLE',
    JSON_ARRAY(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), '湖餐', 48.00, 56.00, '/uploads/scenery/szu-lh-13.webp',
    '紧依水岸的餐厅木质露台，凭栏即可俯瞰碧水绿树，傍晚灯串亮起时最具湖畔度假氛围。',
    '日落前后坐在靠湖木桌旁，以湖面波光为背景拍美食或夜景暖灯。',
    JSON_ARRAY('在湖畔露台吃一顿晚饭，看暮色一点点浸染整片水面。', '晚风配热汤，和同频的人坐在一起就是最好的校园日常。', '伐木餐厅露台的灯亮了，下次路过丽湖记得留一顿饭的时间。'),
    0, 250
),
(
    'SZU-LH-14', '采葛楼炮仗花墙', 'LIHU', '采葛宿舍区南侧围栏花廊', 'FLORA',
    JSON_ARRAY(1, 2, 3), '暖橙', 29.00, 69.00, '/uploads/scenery/szu-lh-14.webp',
    '早春寒意未尽时倾泻而下的橙红炮仗花瀑，累累花串热烈喜庆，点亮返校新学期的第一眼惊喜。',
    '1-2 月晴天贴近花墙 45 度侧拍，用满屏橙红花串做前景虚化。',
    JSON_ARRAY('采葛楼下的炮仗花一开，满墙暖橙就把新学期的元气拉满了。', '像一串串挂在春风里的小灯笼，祝你新的一年红火又明朗。', '把早春第一抹暖橙色花瀑寄给你，愿好消息接踵而至。'),
    0, 260
)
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

SET FOREIGN_KEY_CHECKS = 1;
