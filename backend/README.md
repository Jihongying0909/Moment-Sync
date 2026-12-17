# 后端开发与启动

`pom.xml` 是 Maven 构建入口，`MomentSyncApplication.java` 是 Spring Boot 启动入口。

```text
backend/
├── pom.xml
└── src/
    ├── main/
    │   ├── java/com/momentsync/
    │   │   ├── MomentSyncApplication.java
    │   │   ├── auth/
    │   │   ├── post/
    │   │   ├── comment/
    │   │   ├── moderation/
    │   │   └── web/
    │   └── resources/             # 应用配置和敏感词表
    └── test/java/com/momentsync/  # 集成测试
```

新的 Java 业务包统一建在 `backend/src/main/java/com/momentsync/` 下。

| Java 包 | 代码归属 |
| --- | --- |
| `auth` | 登录和 JWT、当前用户身份、活跃账号检查 |
| `post` | 印记发布、列表、详情和搜索，统一维护公开印记的可见性规则 |
| `comment` | 评论列表、发布及写入事务 |
| `config` | 标签数据库查询、心情和地点预设配置 |
| `media` | 图片校验、存储、公开图片读取 |
| `moderation` | 内容检查接口和敏感词实现 |
| `web` | 统一响应、通用异常处理和健康检查 |
| `admin` | 后续管理端接口 |

例如，新增印记详情在 `post/` 开发。开始写管理接口时，在这里新建 `admin/`，Java 文件声明 `package com.momentsync.admin;`。

包按业务划分。同一业务里，`Controller` 接收 HTTP 请求，`Service` 执行业务规则、管理事务，`Repository` 读写数据库。

## 本地启动

准备 JDK 17 或 21、Maven 3.9+ 和 MySQL 8。在仓库根目录执行 `database/schema.sql`、`database/seed.sql` 后，复制 `.env.example` 为仓库根目录的 `.env` 并填入本机配置。后端启动时会自动导入 `.env`（从仓库根或 `backend/` 启动均可），已 `export` 的 shell 环境变量优先级更高。后端需要 `DB_PASSWORD` 和至少 32 字节的随机 `JWT_SECRET`，数据库主机、端口、名称和用户名可用 `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USERNAME` 设置。终端可用 `openssl rand -hex 32` 生成开发用密钥。

```bash
mvn -f backend/pom.xml clean package
java -jar backend/target/moment-sync-backend-0.1.0-SNAPSHOT.jar
```

另开一个终端验证：

```bash
curl -i http://localhost:8080/api/health
curl -i http://localhost:8080/api/posts/search
```

第一条在连库成功时应返回 `200` 及 `data.database: UP`。第二条未带登录凭证，应返回 `401` 及业务错误码 `40101`。管理后台的本地开发端口默认为 `5173`，其他来源可通过逗号分隔的 `CORS_ALLOWED_ORIGINS` 配置。

### 旧库联调出现缺表错误

先对照后端的 `DB_HOST`、`DB_PORT`、`DB_NAME` 连接同一个 MySQL 库，运行以下只读查询：

```sql
SELECT DATABASE();
SELECT table_name FROM information_schema.tables
WHERE table_schema = DATABASE()
  AND table_name IN ('notification', 'user_follow', 'chat_conversation', 'chat_member', 'chat_message');
SHOW COLUMNS FROM `user` LIKE 'credential_version';
```

五张表均由 `database/schema.sql` 创建。第一周旧库和已经升级过的 V2 库步骤不同，按当前检出版本的 [数据库升级说明](../docs/api.md) 操作。执行前核对脚本里的 `USE moment_sync` 与实际库名；只有缺少账号版本列时才执行账号增量脚本。部分升级过的库先核对具体缺表、缺列，再选对应步骤。

## 初始化本地演示账号

导入 `schema.sql` 和 `seed.sql` 后，首次演示时用 `demo-accounts` profile 启动。按提示给 `student_a`、`student_b` 和 `admin_demo` 分别输入本地密码。每个密码至少 8、最多 72 个 UTF-8 字节。

```bash
printf 'student_a 密码: '; IFS= read -r -s DEMO_STUDENT_A_PASSWORD; printf '\n'
printf 'student_b 密码: '; IFS= read -r -s DEMO_STUDENT_B_PASSWORD; printf '\n'
printf 'admin_demo 密码: '; IFS= read -r -s DEMO_ADMIN_PASSWORD; printf '\n'
export DEMO_STUDENT_A_PASSWORD DEMO_STUDENT_B_PASSWORD DEMO_ADMIN_PASSWORD
java -jar backend/target/moment-sync-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=demo-accounts
unset DEMO_STUDENT_A_PASSWORD DEMO_STUDENT_B_PASSWORD DEMO_ADMIN_PASSWORD
```

初始化只为 `seed.sql` 中仍保留占位密码的三个账号写入 BCrypt 哈希，重复启动保留现有密码。初始化后，后续运行使用普通启动命令。密码通过本地环境传入，请勿提交。

## 登录接口

小程序调用 `POST /api/auth/login`，管理后台调用 `POST /api/admin/auth/login`。两者收到 `data.token` 和 `data.user`。前端在后续请求中携带 `Authorization: Bearer <token>`，可通过 `GET /api/users/me` 获取当前账号，并使用同一个令牌调用已实现的搜索、评论接口。请求格式和错误码见 [账号接口契约](../docs/api.md#账号与登录接口)。

## 测试

从仓库根目录运行 `mvn -f backend/pom.xml clean verify`，统一运行鉴权和搜索评论集成测试，并构建可执行 JAR。测试默认使用 H2。鉴权集成测试也支持真实 MySQL，使用 `APP_TEST_DB_URL`、`APP_TEST_DB_USER`、`APP_TEST_DB_PASSWORD` 指向单独的 `moment_auth_test_*` 测试库。搜索评论的 MySQL 测试用单独的 `interaction_test_*` 测试库，配置见[搜索评论说明](../docs/modules/search-comment-cax.md#验证与复现)。

## 配置和图片上传（陈昂雄）

上传采用本地磁盘存储，部署时将 `UPLOAD_DIR` 指向持久目录，并配置进程的读写权限。`UPLOAD_PUBLIC_BASE_URL` 是小程序能访问的后端公共地址，默认 `http://localhost:8080`，不要附加 `/api`。反向代理需转发 `/api/files/images/**`，并允许至少 11MB 请求体。真机配置 HTTPS 的 request/uploadFile 合法域名及图片访问域名。

支持 JPEG/PNG、10MB、2000 万像素；不支持的格式在上传时返回明确错误。服务重启后目录内图片仍可读取。图片 URL 公开读取，上传需要 JWT；本周不包含私密媒体和孤立上传清理。

标签来自数据库 ACTIVE 记录；心情、地点分别使用 `CAMPUS_MOODS`、`CAMPUS_LOCATIONS` 逗号分隔的部署配置。配置返回值与发布请求字段见 [API 文档](../docs/api.md)。

新增配置/上传测试为 `ConfigMediaIntegrationTest`，包含真实 HTTP multipart 解析、JWT、图片下载和错误返回。默认使用 H2 和临时图片目录；设置 `CONFIG_MEDIA_TEST_DB_URL`、`CONFIG_MEDIA_TEST_DB_USER`、`CONFIG_MEDIA_TEST_DB_PASSWORD` 可在独立 `moment_media_test_*` MySQL 数据库复测。测试会清空该专用库业务表，禁止指定团队业务库。

## 实时聊天连接与 HTTP 兜底

后端同时提供 `/ws/chat` 原生 WebSocket 和现有 `/api/chats/conversations/**` HTTP 接口，无需外部 IM、STOMP 或消息代理。HTTP 与 WebSocket 共享鉴权和聊天业务。客户端连接后首先发送 `{"type":"AUTH","token":"<登录返回 JWT>"}`，收到 AUTH_OK 后发送 SEND / READ / PING。完整请求、响应与恢复约定见 [WebSocket 契约](../docs/api.md#websocket-实时传输已实现)。令牌只在 AUTH 消息中发送，不放 URL；握手头不代替首帧认证。

浏览器可以直接验证（将 `jwt` 替换为本地登录返回的令牌；浏览器来源需在 `CORS_ALLOWED_ORIGINS` 中）：

```javascript
const socket = new WebSocket('ws://localhost:8080/ws/chat');
socket.onmessage = event => console.log(JSON.parse(event.data));
socket.onopen = () => socket.send(JSON.stringify({type: 'AUTH', token: jwt}));
// AUTH_OK 后：
// socket.send(JSON.stringify({type: 'PING', requestId: 'ping-1'}));
// socket.send(JSON.stringify({type: 'SEND', conversationId: '42', messageType: 'TEXT', content: '你好', requestId: 'send-1'}));
```

上线使用 WSS，并在反向代理转发 `/ws/chat` 的 Upgrade/Connection 头；为小程序配置合法 socket 域名。无 Origin 的小程序连接允许，其他 Origin 沿用 CORS 白名单。每用户可以连接多个客户端，账号禁用、密码版本撤销会在命令或推送时关闭失效连接；令牌到期和未认证超时主动回收。

Spring 配置前缀 `moment.chat.websocket` 的可调项如下；均须为正整数，可通过 application.yml、命令行或对应 Spring 环境变量覆盖：

| 属性 | 默认值 | 含义 |
| --- | --- | --- |
| `max-connections` | 1000 | 当前实例连接总数上限 |
| `max-sessions-per-user` | 5 | 每用户已认证连接上限 |
| `auth-timeout-ms` | 10000 | 首帧认证期限 |
| `maintenance-interval-ms` | 1000 | 超时与到期回收间隔 |
| `max-payload-bytes` | 16384 | 完整文本消息上限，包含分片和 UTF-8 检查 |
| `send-buffer-bytes` | 65536 | 每连接并发发送缓冲上限 |
| `send-timeout-ms` | 5000 | Tomcat 原生单次阻塞发送上限，同时用于并发发送超时检查 |

提交后推送使用固定 2 个线程和 256 个排队任务，满队列丢弃提示并记录通用日志；失败连接不阻止其他接收者投递。连接状态与事件分发目前限单应用实例。客户端按服务端消息 ID 去重，断线重连后先认证，再通过 HTTP 补历史和列表/未读数。ACK 和 MESSAGE 到达顺序不固定。网络不稳时继续使用 HTTP 发送、历史、标已读；不要在不知道发送是否成功时盲目重发，以免重复消息。

聊天分享卡使用印记模块的 `PostVisibility.FOR_VIEWER`。发送、读历史和实时投递均检查当前权限。公开印记可显示封面，受限印记只显示文字。

### WebSocket 集成测试

```bash
mvn -f backend/pom.xml -Dtest=ChatWebSocketIntegrationTest,ChatWebSocketPostCardIntegrationTest,ChatWebSocketNativeLimitsIntegrationTest test
```

测试会启动绑定 `127.0.0.1` 的随机端口真实服务，通过 JDK HttpClient WebSocket 客户端验证首帧鉴权、JWT/账号撤销、跨用户访问、多人并发推送、HTTP 发送推送、已读/通知计数、回滚、排队期间踢人/退群/重新入群/解除好友、每接收者卡片隐藏、格式/大小/Origin/连接上限和队列满时恢复。

默认 H2；MySQL 可设置 `WS_TEST_DB_URL`、`WS_TEST_DB_USER`、`WS_TEST_DB_PASSWORD` 后执行相同命令。URL 必须指向独立 `moment_week2_test_*` 库（例如 `jdbc:mysql://127.0.0.1:3306/moment_week2_test_ws`），先创建测试库并授权；测试自行执行 schema/seed。仅重置自身 3001–3006 用户的关系、通知与会话数据，可在同一专用库重复运行；不要指定业务库。

## Week 2 多媒体与个人记忆

本分支新增视频、媒体票据、印记编辑删除、故事集、时间线、胶囊通知和年度报告。已有库须按 [升级说明](../docs/modules/week2-post-memory-lzh.md#数据库升级) 补齐列和表；完整契约见同页。无需额外 Docker、Redis 或消息服务。`UPLOAD_PUBLIC_BASE_URL` 必须是客户端能访问到的后端地址，真机不能使用开发电脑的 localhost。
