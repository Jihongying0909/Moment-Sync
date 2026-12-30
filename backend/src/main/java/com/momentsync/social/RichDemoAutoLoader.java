package com.momentsync.social;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Component;

/**
 * 本地演示库增量同步：当检测到当前 MySQL 库已导入过丰富演示角色（user.id=109 存在），
 * 且尚未同步最新的六大分类结伴打卡项目（buddy_post.id=215）与真实校园组图印记（post.id=257）时，
 * 自动幂等补齐演示数据，避免前端切换分类出现空列表。不影响 H2 测试库或纯净生产库。
 */
@Component
class RichDemoAutoLoader {
    private static final Logger log = LoggerFactory.getLogger(RichDemoAutoLoader.class);

    private final DataSource dataSource;
    private final JdbcClient jdbc;

    RichDemoAutoLoader(DataSource dataSource, JdbcClient jdbc) {
        this.dataSource = dataSource;
        this.jdbc = jdbc;
    }

    @EventListener(ApplicationReadyEvent.class)
    void syncIfRichDemoDatabase() {
        try (Connection conn = dataSource.getConnection()) {
            String product = conn.getMetaData().getDatabaseProductName();
            if (product == null || !product.toLowerCase().contains("mysql")) {
                return;
            }
            long hasRichUsers =
                    jdbc.sql("SELECT COUNT(*) FROM `user` WHERE id = 109")
                            .query(Long.class)
                            .single();
            if (hasRichUsers == 0) {
                return;
            }
            ensureBuddyColumns();
            long hasLatestPacts =
                    jdbc.sql("SELECT COUNT(*) FROM buddy_post WHERE id = 215")
                            .query(Long.class)
                            .single();
            long hasLatestRealPosts =
                    jdbc.sql("SELECT COUNT(*) FROM post WHERE id = 257")
                            .query(Long.class)
                            .single();
            if (hasLatestPacts > 0 && hasLatestRealPosts > 0) {
                return;
            }
            Path sqlFile = findSeedFile();
            if (sqlFile == null) {
                return;
            }
            String raw = Files.readString(sqlFile, StandardCharsets.UTF_8);
            String withoutDdl =
                    raw.replaceAll("(?s)-- BEGIN_DYNAMIC_DDL.*?-- END_DYNAMIC_DDL", "")
                            .replaceAll("(?im)^\\s*USE\\s+\\S+;\\s*$", "");
            ScriptUtils.executeSqlScript(
                    conn,
                    new ByteArrayResource(withoutDdl.getBytes(StandardCharsets.UTF_8)));
            log.info("Synced latest rich demo check-in pacts and grouped SZU campus photos from {}", sqlFile);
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

    private Path findSeedFile() {
        for (String candidate :
                new String[] {"database/seed_rich_demo.sql", "../database/seed_rich_demo.sql"}) {
            Path p = Path.of(candidate).toAbsolutePath().normalize();
            if (Files.isRegularFile(p)) return p;
        }
        return null;
    }
}
