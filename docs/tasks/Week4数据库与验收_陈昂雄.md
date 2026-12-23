# 第四周数据库与后端验收 · 陈昂雄

2026-12-17，基线为 `develop@3371c86`。本地初始化、备份恢复、接口检查和自动化测试通过。团队云端连接信息、环境 ID、测试版本和真机证据尚未取得，不能据此封板。

[41 项真机验收记录](Week4真机验收_陈昂雄.md) · [缺陷记录](../bugs.md) · [分工](Week4后端分工.md) · [数据库工具](../../database/week4/)

## 12 月 23 日合并后复测

以 `develop@c232b0e` 为基线，在独立 MySQL 26.7.0 上复测。以下结果仅覆盖本地，云端迁移状态、实际部署版本和双机操作待确认。

- **图片评论**　正式检查现在共 31 项。`comment_image_urls` 核对 `comment.image_urls` 为允许 NULL 的 utf8mb4 TEXT。缺列、类型不符、NOT NULL 和字符集不符均返回非零。旧库仍可执行 `backup`，已验证迁移前备份能恢复到空库。重复执行迁移后检查通过。登录和只读接口检查不能代替字段核对。
- **旧库升级**　先确认目标库，启用云图片时设置 `REQUIRE_CLOUD_IMAGES=1`，按下方步骤备份并验证异库恢复。若原库缺列，恢复副本此时也应仅在该字段上失败。先在副本验证 [week4_comment_images.sql](../../database/week4_comment_images.sql)，确认列定义和既有数据，再安排原库升级和服务重启。已有同名列但定义不同时应单独评审，脚本不会覆盖。新库已含字段。
- **评论与通知**　B 在印记 3 发布带图评论 4，A 回复 5。每页一条仍能显示被回复者“小频”。用真实 HTTP 通知数据调用小程序通知页和消息中心的点击处理，两类新通知均打开印记 3。历史通知未改写。父评论被删除后，回复保留但不显示被回复者。
- **回归**　Java 17，Maven verify 284 项通过、0 跳过。九组使用独立 MySQL 库。另用 H2 重跑互动和社交 27 项通过。小程序、管理端和部署脚本共 144 项 Node 测试通过。三账号登录与 20 个点位、风物墙和图片读取通过。

### 双机报名准备

在明确选定的演示库中按需执行下列命令。它会校验库名和 A、B 演示账号，在没有可用场次时写入一条招募。常规 `check`、`backup` 不创建招募。

```bash
database/week4/db.sh prepare-buddy "$DB_NAME"
```

使用输出的 `READY` 行中的 ID 和时间。在 A 名下复用未来、开放且无人报名的同名四人招募，或新建数据库日期七天后 14 点的活动。保留旧场次和报名。B 报名前应为 1/4，连报两次应为 2/4。报名后再次执行会准备下一场。本机连续及并发执行均复用空场次，错误库名和停用账号均未写入。

## 12 月 17 日本地结果

| 验证 | 结果和证据 |
| --- | --- |
| 两种空库初始化 | 原始脚本在独立实例执行成功，另用封装脚本在自定义库名复现。33 张 InnoDB 表、53 条外键、所有字符列 utf8mb4，粤海 12 处、丽湖 8 处。4 条整数显示宽度弃用告警，不影响执行 |
| 账号与种子 | 初始化后 29 项通过，3 个密码为占位符。使用 demo-accounts 初始化后 30 项通过，A、B 和管理员均实际登录。初始通知未读 A/B 为 2/0，聊天未读为 0/2 |
| 防误操作 | 非空库再次初始化被拒绝，密码未就绪时正式检查返回非零。独立故障样本改错评分计数和封面地址后，检查分别检出 1 条不一致、仅 19 条路径匹配。仓库内备份和系统库操作均被拒绝。提 PR 前复测了空库、替换一张表但总数不变、额外触发器以及导出文件缺表，均未生成成功备份 |
| 真实后端 HTTP | 本机 Java 17 + MySQL 26.7.0，健康检查 UP。A、B 访问个人信息、好友、会话、通知、首页、搜索、圈子、搭子、推荐、故事集、记忆馆和明信片，管理员访问印记列表。20 个点位的详情、墙和匿名 WebP 下载均通过 |
| 公开、关系可见、私密 | A 向圈 1 发三种可见性的关联印记。首页、搜索、详情、评论、风物墙中，A 可读 3 条、B 可读 2 条、陌生 C 可读 1 条。B 的圈子栏含公开帖，C 的圈子栏无该帖。C 申请、A 接受后双向好友成立，C 可读 2 条 |
| 互动与治理 | B 评论，A 回复。评分 3 改 5 仍只有一条，回响和收藏成功。举报待审时公开帖仍可见，管理员下架后从 B 的各入口及收藏隐藏，作者删除关系可见帖后 B 也无法读取 |
| 风物与同频 | 想去添加、取消成功。同一点三帖只产生一枚章。实际上传两张 PNG，公开和私密明信片待审时均不出现在 B 的墙，通过后仅公开卡展示，下架后均隐藏。两卡同点只产生一枚章。双人时光线和搭子报名通过 |
| 重启后核对 | 再次登录，A/B 通知未读为 8/1，聊天未读为 0/2，与数据库一致。单聊、群聊历史各 1 条，两个印章、两张明信片、5 条管理审计保留。复用同一媒体目录，两个上传文件经 HTTP 下载后逐字节相同 |
| 自动化 | Maven 3.9.11 默认 266 项中 252 通过、14 项仅 MySQL 执行。为 9 组测试分别指定专库后重跑整套，266 通过、0 跳过，其余测试沿用 H2。另在各自 MySQL 库复核风物发现 6 项、风物治理 21 项，这 27 项与全套重叠。后端打包成功 |
| 前端配套 | 按手册第 9 节执行 Node 测试，110 项全通过。管理后台构建成功，Vite 提示存在超过 500 kB 的压缩后代码块 |

**遗留**　已测范围未发现 P0/P1。预置搭子活动日期已过且 B 已报名，见 [W4-CAX-01](../bugs.md)。无可据以判断云端和真机通过的证据。项目目标 MySQL 8，云端应在实际版本复核。

### 复测数据库隔离

默认执行 `mvn -f backend/pom.xml test`。要复测默认跳过的 14 项，为 RELATIONSHIP 和 CHAT 分别新建两个独立的 `moment_week2_test_*` 库，并设置各自的 `<前缀>_TEST_DB_URL`、`<前缀>_TEST_DB_USER`、`<前缀>_TEST_DB_PASSWORD`，再执行相同命令。URL 采用 `jdbc:mysql://主机:端口/专用库名`。本轮其余七组为 APP、CONFIG_MEDIA、WEEK2、WS、SOCIAL、INTERACTION、POST，库名分别使用以下前缀，每个库后缀独立。

```text
APP           moment_auth_test_
CONFIG_MEDIA  moment_media_test_
WEEK2         moment_week2_test_
WS            moment_week2_test_
SOCIAL        moment_week2_test_social_
INTERACTION   interaction_test_
POST          moment_post_test_
```

风物两组单独执行。每次给 SCENERY 指定不同的空库 `moment_week3_test_*`，分别附加 `-Dtest=SceneryDiscoveryIntegrationTest` 和 `-Dtest=SceneryGovernanceIntegrationTest`。不将该环境变量用于无关测试。测试夹具会写入与清理数据。

## 迁移选择

只对全新空库执行下列顺序。现有库先备份并比对结构和已执行记录。任何差异单独评审，禁止盲目重跑、覆盖或修改历史迁移。

| 文件 | 当前新库处理 | 已有库核对依据 |
| --- | --- | --- |
| schema.sql → seed.sql | 依次一次 | 结构与固定 ID 种子，勿用 INSERT IGNORE 掩盖已有冲突 |
| migrate_v1_to_v2.sql | 跳过 | 仅从 V1 升级时评估，当前已含账号、印记、评论等新字段 |
| migrate_week2_account.sql、migrate_week2_chat.sql | 跳过 | user.credential_version、chat_member.joined_after_message_id 已有 |
| migrate_week2_relationships.sql | 跳过 | friend_request 的 pending_low、pending_high 和待处理关系唯一约束已有 |
| migrate_week2_buddy_message.sql、migrate_week2_post_memory.sql | 跳过 | buddy_message、media_asset、capsule_notification、circle_pinned 和圈子外键已有 |
| week3_scenery_migration_and_seed.sql | 跳过 | 四张风物表、post.scenery_spot_id 和 20 个点位已有，重跑可能覆盖已编辑的点位 |
| migrate_week3_postcard_review.sql、migrate_week3_scenery_references.sql | 跳过 | 明信片状态、审核索引和 4 条点位外键已有 |
| week4_comment_images.sql | 跳过 | 旧库缺少 comment.image_urls 时，按上方升级流程执行 |

12 月 23 日文件 SHA-256，换提交后重新核对。

```text
15c1e2dd060e8baf131842f16d28e41e36912c27c9bc42adf46f21aad9108717  database/schema.sql
a200127fbfc84599f5c3569821d09d81f55c03196aea868f3d4f70de83e72f41  database/seed.sql
```

## 交接后操作

1. 廖子豪确认环境、实例、库名和连接方式，通过私密渠道交接。使用独立的 utf8mb4 空库和能看到该库全部表的账号，初始化期间停止其他写入。仓库外准备权限为 600 的 MySQL 客户端配置，在 `[client]` 设置主机、端口、用户、密码及团队要求的 TLS 参数。确认目标实例，避免本地登录路径覆盖配置。
2. 在仓库根目录设置 `MYSQL_CNF` 为配置文件绝对路径，`DB_NAME` 为已创建的目标库名。原始脚本写死了 `USE moment_sync`，封装脚本只取其后的语句并明确选择目标库。首次执行如下。

```bash
mysql --defaults-file="$MYSQL_CNF" --database="$DB_NAME" -e 'SELECT DATABASE(), VERSION(), @@character_set_database; SHOW TABLES;'
database/week4/db.sh init-empty "$DB_NAME"
```

3. 初始化只允许密码检查为 WAIT。DDL 可能部分成功，若中断，保留日志和现场，核对已建结构再处理，勿清库重试。按[后端说明](../../backend/README.md#初始化本地演示账号)由部署负责人使用 demo-accounts 完成首次密码设置，之后以普通模式运行。等待健康检查 UP。
4. 下面的检查针对本周演示数据基线，列为结果、项目、实际值、期望值。若团队主动改了种子、点位或好友关系，逐项核对差异，勿自动覆盖。脚本检查 BCrypt 格式，密码是否匹配由登录验证。以私密方式设置 DEMO_STUDENT_A_PASSWORD、DEMO_STUDENT_B_PASSWORD、DEMO_ADMIN_PASSWORD 和可信的 HTTPS 服务根地址 SERVICE_ORIGIN。接口脚本除登录外只读，需能直接访问服务，不能替代微信容器调用和真机测试。

```bash
database/week4/db.sh check
python3 database/week4/smoke.py "$SERVICE_ORIGIN"
unset DEMO_STUDENT_A_PASSWORD DEMO_STUDENT_B_PASSWORD DEMO_ADMIN_PASSWORD
```

5. 按[真机清单](Week4真机验收_陈昂雄.md)记录两台异地设备、版本、身份及证据，后端同步看日志和数据库。专项自动化测试只能使用专用测试库，禁止指向演示库。交付前执行 `mvn -f backend/pom.xml test`。

## 云图片兼容复测（12 月 22 日）

本机 MySQL 8.0.44 隔离实例验证。未访问组内联调库。

- 普通环境保留 33 张基础表。启用云图片后，CloudImageStore 会额外创建 `moment_image_bytes`，其 `asset_key` 使用 ASCII，其余业务字符列仍检查 utf8mb4。
- 云端检查和备份前执行 `export REQUIRE_CLOUD_IMAGES=1`。图片表不存在、不可见或缺少必要列时停止。空库初始化时先不设置此变量，待启用云图片的后端启动并建表后再设置。
- 33 表备份通过。按云端表定义创建图片表后，写入 800000 字节二进制测试数据，34 表导出、压缩校验和异库恢复通过，恢复前后字节相同。额外未知表和云模式缺图片表均被拒绝。纯种子库只读检查 29 项通过，密码占位项按预期为 WAIT。
- 真实联调库的备份、恢复及图片读取需由部署负责人另行验证。

## 备份与恢复记录

首轮两次带数据的备份均通过压缩检查和 SHA-256 校验，均恢复到独立空库。用相同版本 mysqldump 去除注释、按主键排序导出，原库与恢复库的结构和数据摘要分别相同。含登录凭据散列的临时副本不交付。另保存一份密码仍为占位符的纯种子备份，已在第三个空库复核。

| 本地批次 | 压缩包 SHA-256 | 原库和恢复库共同的有序导出 SHA-256 |
| --- | --- | --- |
| 演示账号初始化后 | `4e08dac5d609053650b49c05c6087a86681a0b2d67a69f2bef921300051a8277` | `1a856fb8ca578fe08afae2e99e4303f3afbe656afb38c19e92ece8eac182def6` |
| 联调写入后 | `b0cc294480b682c82a0bab94097a250f4fe269044840cdf63ef8f5aeb2f20721` | `6f4e7d29fcc304abc8353d19cbb0c287e89e9856d087c31209bed75275410df9` |
| 纯种子 | `1720fa5fe189a925b39c29301efa3885ee3df36fc77b6b1b20fd79e3c6f07348` | 29 项通过，3 个占位密码已核对 |

云端演示前设置 BACKUP_DIR 为仓库外受控的私有目录，暂停结构变更并协调停止业务写入。脚本在导出前核对当前 schema.sql 的完整表名和 InnoDB 引擎，导出后再核对压缩包中的建表清单。若失败，勿将 .part 文件用于恢复。脚本依赖 Bash、mysql、mysqldump、gzip 和 shasum。若库中有额外对象、旧版表结构或账号不能查看所有表、触发器、例程和事件，请使用实例完整备份。压缩包未加密，应存放在加密受控位置。另由廖子豪保留媒体和部署版本。

```bash
set -eo pipefail
backup=$(database/week4/db.sh backup)
(cd "$backup" && shasum -a 256 -c SHA256SUMS)
```

恢复演练只在另行准备的全新隔离库操作。设置 RESTORE_CNF、RESTORE_DB，确认连接和可见权限，禁止覆盖演示库。

```bash
set -eo pipefail
test -n "$RESTORE_DB" && test "$RESTORE_DB" != "$DB_NAME" || exit 1
target=(mysql --defaults-file="$RESTORE_CNF" --default-character-set=utf8mb4 --database="$RESTORE_DB")
test "$("${target[@]}" -BN -e 'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()')" = 0
(cd "$backup" && shasum -a 256 -c SHA256SUMS)
gzip -dc "$backup/data.sql.gz" | "${target[@]}"
MYSQL_CNF="$RESTORE_CNF" DB_NAME="$RESTORE_DB" database/week4/db.sh check
```

恢复后对照账号、业务条数、未读数和媒体。部署负责人将隔离服务指向恢复库并复测。若需回滚，暂停写入、保留故障现场，确认备份后新增数据的处理办法，再由部署负责人切换到已验证的数据库和对应服务版本，重新验证健康检查、登录和核心流程。

| 云端待填 | 状态 |
| --- | --- |
| 环境 ID、实例版本、后端提交、迁移版本、执行时间与执行人 | 待交接 |
| 账号、种子、迁移差异、健康检查及 HTTPS 资源 | 待执行 |
| 演示期间关闭自动暂停、记录设置和恢复时间 | 待确认 |
| 备份时间、受控位置、校验值、恢复结果和重部署后持久性 | 待验证 |
| 体验版批次、P0/P1 复测、剩余缺陷、回滚版本 | 待双机联调 |
