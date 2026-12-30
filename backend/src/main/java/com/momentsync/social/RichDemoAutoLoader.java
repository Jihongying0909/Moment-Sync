package com.momentsync.social;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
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
