package com.momentsync.social;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Component;

/**
 * MySQL 演示数据与结伴打卡表结构开机自动幂等同步：
 * 1. 自动补齐 buddy_post 新增字段与 buddy_checkin 打卡记录表，免去手工 DDL；
 * 2. 当检测到当前 MySQL 库尚未同步全套 32 处深大风物、演示同学（id=109）、六大分类结伴打卡（id=215）
 *    或最新深大实拍组图印记（id=265）时，优先从本地 database/seed_rich_demo.sql（开发机）或
 *    jar 内置 classpath:db/seed_rich_demo_cloud.sql（云托管容器，不覆盖线上真实注册用户）自动幂等导入。
 * 不影响 H2 自动化测试库；如需在纯净生产库关闭可通过 MOMENT_DEMO_AUTO_SEED=false 禁用。
 */
@Component
class RichDemoAutoLoader {
    private static final Logger log = LoggerFactory.getLogger(RichDemoAutoLoader.class);

    private final DataSource dataSource;
    private final JdbcClient jdbc;
    private final boolean autoSeedEnabled;

    RichDemoAutoLoader(
            DataSource dataSource,
            JdbcClient jdbc,
            @Value("${moment.demo.auto-seed:${MOMENT_DEMO_AUTO_SEED:true}}")
                    boolean autoSeedEnabled) {
        this.dataSource = dataSource;
        this.jdbc = jdbc;
        this.autoSeedEnabled = autoSeedEnabled;
    }

    @EventListener(ApplicationReadyEvent.class)
    void syncIfMySqlDatabase() {
        try (Connection conn = dataSource.getConnection()) {
            String product = conn.getMetaData().getDatabaseProductName();
            if (product == null || !product.toLowerCase().contains("mysql")) {
                return;
            }
            ensureBuddyColumns();
            if (!autoSeedEnabled) {
                return;
            }
            repairSignedAssetUrls();
            repairDuplicateSceneryMedia();
            long spotCount =
                    jdbc.sql("SELECT COUNT(*) FROM scenery_spot")
                            .query(Long.class)
                            .single();
            long hasRichUsers =
                    jdbc.sql("SELECT COUNT(*) FROM `user` WHERE id = 109")
                            .query(Long.class)
                            .single();
            long hasLatestPacts =
                    jdbc.sql("SELECT COUNT(*) FROM buddy_post WHERE id = 215")
                            .query(Long.class)
                            .single();
            long hasLatestRealPosts =
                    jdbc.sql("SELECT COUNT(*) FROM post WHERE id = 265")
                            .query(Long.class)
                            .single();
            if (spotCount >= 32 && hasRichUsers > 0 && hasLatestPacts > 0 && hasLatestRealPosts > 0) {
                return;
            }
            String raw = loadSeedSql();
            if (raw == null || raw.isBlank()) {
                return;
            }
            String withoutDdl =
                    raw.replaceAll("(?s)-- BEGIN_DYNAMIC_DDL.*?-- END_DYNAMIC_DDL", "")
                            .replaceAll("(?im)^\\s*USE\\s+\\S+;\\s*$", "");
            ScriptUtils.executeSqlScript(
                    conn,
                    new ByteArrayResource(withoutDdl.getBytes(StandardCharsets.UTF_8)));
            log.info("Auto-synced 32 SZU scenery spots, buddy check-in pacts and rich demo campus posts");
        } catch (Exception ex) {
            log.warn("Skipped automatic rich demo sync: {}", ex.getMessage());
        }
    }

    private void ensureBuddyColumns() {
        if (colCount("buddy_post", "cover_url") == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN cover_url VARCHAR(500) DEFAULT NULL AFTER description").update();
        }
        if (colCount("buddy_post", "target_days") == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN target_days INT NOT NULL DEFAULT 7 AFTER max_members").update();
        }
        if (colCount("buddy_post", "daily_minutes") == 0) {
            jdbc.sql("ALTER TABLE buddy_post ADD COLUMN daily_minutes INT NOT NULL DEFAULT 45 AFTER target_days").update();
        }
        jdbc.sql(
                        """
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
""")
                .update();
    }

    private long colCount(String table, String col) {
        return jdbc.sql(
                        "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema ="
                            + " DATABASE() AND table_name = ? AND column_name = ?")
                .params(table, col)
                .query(Long.class)
                .single();
    }

    private static final Map<String, List<String>> CURATED_MULTI_MEDIA_BY_TITLE =
            Map.ofEntries(
                    Map.entry(
                            "岁末杜鹃山红杉与时光广场苹果灯：祝我们新岁皆胜意🍎",
                            List.of(
                                    "/uploads/scenery/spot-inner-03.webp",
                                    "/uploads/scenery/spot-inner-34.webp",
                                    "/uploads/scenery/szu-real-129.webp")),
                    Map.entry(
                            "期末冲刺夜的汇典楼：暖黄窗格与满桌彩色复习手账",
                            List.of(
                                    "/uploads/scenery/szu-real-21.webp",
                                    "/uploads/scenery/buddy-photo-07.webp")),
                    Map.entry(
                            "金秋十月异木棉大道：抬头撞见满树温柔粉云",
                            List.of(
                                    "/uploads/scenery/demo-photo-06.webp",
                                    "/uploads/scenery/szu-real-45.webp")),
                    Map.entry(
                            "盛夏清晨八点的文山湖：第一朵舒展的青荷与黑天鹅",
                            List.of(
                                    "/uploads/scenery/spot-inner-01.webp",
                                    "/uploads/scenery/szu-real-63.webp")),
                    Map.entry(
                            "春日丽湖寻花手账：三月风铃木与五月蓝花楹",
                            List.of(
                                    "/uploads/scenery/spot-inner-21.webp",
                                    "/uploads/scenery/spot-inner-19.webp")),
                    Map.entry(
                            "演会中心广场亮起了巨型红苹果灯，岁末氛围感拉满🍎",
                            List.of(
                                    "/uploads/scenery/szu-real-129.webp",
                                    "/uploads/scenery/szu-real-130.webp")),
                    Map.entry(
                            "《写给深大的情书》：草坪满月灯与红台阶之夜",
                            List.of(
                                    "/uploads/scenery/szu-real-01.webp",
                                    "/uploads/scenery/szu-real-02.webp",
                                    "/uploads/scenery/szu-real-03.webp")),
                    Map.entry(
                            "10590 毕业歌会现场直击！今夜演会星海沸腾",
                            List.of(
                                    "/uploads/scenery/szu-real-04.webp",
                                    "/uploads/scenery/szu-real-05.webp",
                                    "/uploads/scenery/szu-real-06.webp")),
                    Map.entry(
                            "高处俯瞰荔园晚霞三部曲：球场灯火与咸蛋黄落日同框",
                            List.of(
                                    "/uploads/scenery/szu-real-49.webp",
                                    "/uploads/scenery/szu-real-50.webp",
                                    "/uploads/scenery/szu-real-51.webp")),
                    Map.entry(
                            "晚上十点半的图书馆：每一扇暖光窗格都在发光",
                            List.of(
                                    "/uploads/scenery/szu-real-21.webp",
                                    "/uploads/scenery/szu-real-22.webp",
                                    "/uploads/scenery/szu-real-23.webp")),
                    Map.entry(
                            "元平田径场三部曲：晴空双子塔、落日金跑道与雨夜灯光",
                            List.of(
                                    "/uploads/scenery/szu-real-24.webp",
                                    "/uploads/scenery/szu-real-25.webp",
                                    "/uploads/scenery/szu-real-26.webp")),
                    Map.entry(
                            "夜色里的汇星楼方洞灯火与南区圆环连廊暮色",
                            List.of(
                                    "/uploads/scenery/szu-real-134.webp",
                                    "/uploads/scenery/szu-real-135.webp",
                                    "/uploads/scenery/szu-real-133.webp")),
                    Map.entry(
                            "纯白几何洞洞楼：百看不厌的深大建筑线条美学",
                            List.of(
                                    "/uploads/scenery/szu-real-16.webp",
                                    "/uploads/scenery/szu-real-17.webp",
                                    "/uploads/scenery/szu-real-18.webp")));

    private static final Map<Long, List<String>> FALLBACK_MEDIA_BY_SPOT =
            Map.ofEntries(
                    Map.entry(1L, List.of("/uploads/scenery/spot-inner-01.webp", "/uploads/scenery/szu-real-63.webp", "/uploads/scenery/szu-real-64.webp")),
                    Map.entry(2L, List.of("/uploads/scenery/spot-inner-02.webp", "/uploads/scenery/szu-real-67.webp", "/uploads/scenery/szu-real-68.webp")),
                    Map.entry(3L, List.of("/uploads/scenery/spot-inner-03.webp", "/uploads/scenery/demo-photo-02.webp", "/uploads/scenery/spot-inner-34.webp")),
                    Map.entry(4L, List.of("/uploads/scenery/spot-inner-04.webp", "/uploads/scenery/demo-photo-08.webp", "/uploads/scenery/spot-inner-33.webp")),
                    Map.entry(5L, List.of("/uploads/scenery/demo-photo-06.webp", "/uploads/scenery/spot-inner-05.webp", "/uploads/scenery/szu-real-45.webp")),
                    Map.entry(7L, List.of("/uploads/scenery/spot-inner-07.webp", "/uploads/scenery/szu-real-16.webp", "/uploads/scenery/szu-real-18.webp")),
                    Map.entry(8L, List.of("/uploads/scenery/spot-inner-08.webp", "/uploads/scenery/demo-photo-01.webp", "/uploads/scenery/buddy-photo-07.webp")),
                    Map.entry(9L, List.of("/uploads/scenery/spot-inner-09.webp", "/uploads/scenery/szu-real-04.webp", "/uploads/scenery/szu-real-01.webp")),
                    Map.entry(10L, List.of("/uploads/scenery/spot-inner-10.webp", "/uploads/scenery/szu-real-79.webp", "/uploads/scenery/szu-real-80.webp")),
                    Map.entry(11L, List.of("/uploads/scenery/spot-inner-11.webp", "/uploads/scenery/demo-photo-05.webp", "/uploads/scenery/szu-real-75.webp")),
                    Map.entry(12L, List.of("/uploads/scenery/spot-inner-12.webp", "/uploads/scenery/demo-photo-03.webp", "/uploads/scenery/buddy-photo-15.webp")),
                    Map.entry(13L, List.of("/uploads/scenery/spot-inner-19.webp", "/uploads/scenery/szu-real-14.webp", "/uploads/scenery/szu-real-15.webp")),
                    Map.entry(14L, List.of("/uploads/scenery/spot-inner-20.webp", "/uploads/scenery/szu-real-34.webp", "/uploads/scenery/szu-real-65.webp")),
                    Map.entry(16L, List.of("/uploads/scenery/spot-inner-22.webp", "/uploads/scenery/szu-real-49.webp", "/uploads/scenery/szu-real-51.webp")),
                    Map.entry(17L, List.of("/uploads/scenery/spot-inner-23.webp", "/uploads/scenery/szu-real-71.webp", "/uploads/scenery/szu-real-73.webp")),
                    Map.entry(18L, List.of("/uploads/scenery/spot-inner-24.webp", "/uploads/scenery/szu-real-74.webp", "/uploads/scenery/szu-real-07.webp")),
                    Map.entry(19L, List.of("/uploads/scenery/spot-inner-25.webp", "/uploads/scenery/szu-real-35.webp", "/uploads/scenery/szu-real-70.webp")),
                    Map.entry(20L, List.of("/uploads/scenery/spot-inner-26.webp", "/uploads/scenery/szu-real-10.webp", "/uploads/scenery/szu-real-83.webp")));

    /**
     * 幂等修复 BuddyController 早期未调用 MediaAssets.authorizeReference() 时，
     * 将带临时票据的 /api/files/assets/<key>?ticket=... 误写入 post_media / buddy_checkin 的历史记录，
     * 还原为 media_asset.source_url 以便票据校验通过。
     */
    private void repairSignedAssetUrls() {
        int fixedPostMedia =
                jdbc.sql(
                                """
                                UPDATE post_media pm
                                JOIN media_asset ma
                                  ON pm.media_url LIKE CONCAT('%/api/files/assets/', ma.asset_key, '?ticket=%')
                                SET pm.media_url = ma.source_url
                                WHERE pm.media_url LIKE '%/api/files/assets/%?ticket=%'
                                """)
                        .update();
        int fixedCheckins =
                jdbc.sql(
                                """
                                UPDATE buddy_checkin bc
                                JOIN media_asset ma
                                  ON bc.image_url LIKE CONCAT('%/api/files/assets/', ma.asset_key, '?ticket=%')
                                SET bc.image_url = ma.source_url
                                WHERE bc.image_url LIKE '%/api/files/assets/%?ticket=%'
                                """)
                        .update();
        if (fixedPostMedia > 0 || fixedCheckins > 0) {
            log.info(
                    "Repaired signed asset URLs: post_media={}, buddy_checkin={}",
                    fixedPostMedia,
                    fixedCheckins);
        }
    }

    /**
     * 幂等修复早期 seed_rich_demo_cloud.sql 按 p.id 取模覆写导致的“同帖多图全变成同一张 /uploads/scenery/*”历史数据。
     * 仅作用于同一 post_id 下存在多条且全部指向同一张 /uploads/scenery/ 图片的记录，绝不改动用户实拍图。
     */
    private void repairDuplicateSceneryMedia() {
        List<Long> affectedPostIds =
                jdbc.sql(
                                """
                                SELECT post_id
                                FROM post_media
                                GROUP BY post_id
                                HAVING COUNT(*) > 1
                                   AND COUNT(DISTINCT media_url) = 1
                                   AND MIN(media_url) LIKE '/uploads/scenery/%'
                                """)
                        .query(Long.class)
                        .list();
        if (affectedPostIds.isEmpty()) {
            return;
        }
        int repairedPosts = 0;
        for (Long postId : affectedPostIds) {
            var postMeta =
                    jdbc.sql("SELECT title, scenery_spot_id FROM post WHERE id = ?")
                            .param(postId)
                            .query((rs, rowNum) -> Map.entry(
                                    rs.getString("title") == null ? "" : rs.getString("title"),
                                    rs.getObject("scenery_spot_id") == null
                                            ? 0L
                                            : rs.getLong("scenery_spot_id")))
                            .optional();
            if (postMeta.isEmpty()) {
                continue;
            }
            String title = postMeta.get().getKey();
            long spotId = postMeta.get().getValue();
            List<String> urls = CURATED_MULTI_MEDIA_BY_TITLE.get(title);
            if (urls == null && spotId > 0) {
                urls = FALLBACK_MEDIA_BY_SPOT.get(spotId);
            }
            if (urls == null || urls.size() < 2) {
                continue;
            }
            List<Long> mediaIds =
                    jdbc.sql("SELECT id FROM post_media WHERE post_id = ? ORDER BY sort_order ASC, id ASC")
                            .param(postId)
                            .query(Long.class)
                            .list();
            for (int i = 0; i < mediaIds.size(); i++) {
                String targetUrl = urls.get(i % urls.size());
                jdbc.sql("UPDATE post_media SET media_url = ? WHERE id = ?")
                        .params(targetUrl, mediaIds.get(i))
                        .update();
            }
            repairedPosts++;
        }
        if (repairedPosts > 0) {
            log.info("Repaired duplicate scenery media URLs on {} posts", repairedPosts);
        }
    }

    private String loadSeedSql() throws Exception {
        ClassPathResource cp = new ClassPathResource("db/seed_rich_demo_cloud.sql");
        if (cp.exists()) {
            try (InputStream in = cp.getInputStream()) {
                return new String(in.readAllBytes(), StandardCharsets.UTF_8);
            }
        }
        for (String candidate :
                new String[] {"database/seed_rich_demo.sql", "../database/seed_rich_demo.sql"}) {
            Path p = Path.of(candidate).toAbsolutePath().normalize();
            if (Files.isRegularFile(p)) {
                return Files.readString(p, StandardCharsets.UTF_8);
            }
        }
        return null;
    }
}
