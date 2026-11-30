# Moment Sync 微信小程序端（`miniprogram/`）

原生微信小程序工程，零第三方 UI 框架或运行时依赖，统一采用原创纸张手账视觉规范（`#f7f3e8` 暖米纸底、`#fffdf6` 纸卡、`#4d5146` 墨线描边、`#dce7cf` 鼠尾草绿、`#f2e4ad` 淡姜黄、`#e5987e` 暖珊瑚）。

## 1. 目录结构（V2 完整版）

```text
miniprogram/
├─ app.js                       # 宿主启动入口：装配公共服务并向业务子模块注入适配器
├─ app.json                     # 四栏 TabBar（时光 / 同频 / 消息 / 我的）与 15 个页面路由注册
├─ app.wxss                     # 全局设计变量与公共纸张手账样式
├─ project.config.json          # 微信开发者工具导入配置（touristappid）
├─ config/
│  └─ env.js                    # HTTP API 与 WebSocket (/ws/chat) 基础地址解析与本地覆写
├─ services/
│  ├─ request.js                # 统一 HTTP 请求与图片上传网关（Bearer 注入、ApiResponse 解包、401 联动）
│  ├─ auth.js                   # 登录态存储、当前用户归一化、401 防抖重入锁与原路径回跳
│  ├─ config.js                 # 标签 / 心情 / 地点配置拉取（BIGINT 字符串安全、并发去重与 TTL 缓存）
│  ├─ ws.js                     # WebSocket 实时通信层（纯路径握手 + 首帧 AUTH/AUTH_OK、心跳、指数退避重连与 HTTP 轮询兜底）
│  ├─ unread.js                 # 全局未读计数与「消息」TabBar 角标同步（对齐 CHAT/NOTIFICATION_UNREAD_COUNT 与 unread-count/read-all）
│  └─ router.js                 # V2 统一路由表与导航器（自动区分四栏 Tab 页与普通页栈）
├─ components/
│  ├─ brand-logo/               # 拾光同频动态品牌图标组件
│  ├─ picker-shared.js          # 配置选择器纯函数逻辑
│  ├─ tag-picker/               # 多选标签组件（支持数量上限拦截与一键清空）
│  ├─ mood-picker/              # 单选心情组件（支持再次点击取消）
│  └─ location-picker/          # 单选校园地点组件（支持再次点击取消）
├─ pages/
│  ├─ login/                    # 普通用户账号密码登录页
│  └─ profile/                  # 个人中心页（底部 Tab「我的」+ 拾光记忆馆 2×2 宫格 + 拾光助手入口）
├─ modules/
│  ├─ post/                     # 印记模块：首页列表（含拾光助手入口）、发布页（含拾光润色弹窗）、详情页
│  ├─ search-comment/           # 搜索与评论模块：搜索页、首页搜索入口组件、详情评论面板组件
│  ├─ memory/                   # 个人记忆馆四件套：四维时光轴、记忆故事集（含好友共建）、时光胶囊、年度拾光报告
│  ├─ agent/                    # 「拾光助手」Agent：发布润色弹窗组件、智能对话页与故事集/关注显式确认卡
│  ├─ social/                   # 「同频」Tab 广场宿主入口（圈子 / 搭子 / 同频推荐）
│  └─ chat/                     # 「消息」Tab 宿主入口（聊天会话 / 站内通知 / 实时连接状态与一键已读）
└─ tests/
   ├─ host-foundation.test.cjs  # 第一周宿主公共层、选择器组件与跨模块装配自动化测试
   └─ week2-foundation.test.cjs # 第二周 V2 四栏底座、WS/未读、记忆馆四件套（含胶囊锁定期守卫）与拾光助手确认闭环测试
```

## 2. 本地运行与调试

1. 启动本地 MySQL 与 `backend/` Spring Boot 服务（默认监听 `http://localhost:8080`）。
2. 打开**微信开发者工具**，选择「导入项目」，目录指向本仓库下的 `miniprogram/` 目录（工程内置 `touristappid` 测试配置并关闭开发期域名强校验）。
3. 如需在真机或局域网联调自定义后端地址，可在开发者工具 Console 执行：
   ```js
   wx.setStorageSync('moment_sync_api_base_url', 'http://<你的局域网IP>:8080/api')
   ```
   WebSocket 地址会自动从 API 地址派生为 `ws://<你的局域网IP>:8080/ws/chat`（也可用 `moment_sync_ws_base_url` 单独覆写），切勿将个人局域网 IP 或真实密钥提交入库。

## 3. 前端编码与协作规范

1. **统一服务调用**：新增页面通过 `const { getServices } = require('.../app')` 获取 `{ auth, http, config, router, ws, unread, memory, agent }`，禁止在业务页面私自拼接 Header、硬编码存储键名或内置假数据。
2. **BIGINT 字符串安全**：后端所有 64 位主键均以字符串返回，前端全链路保持字符串传递与比对，严禁调用 `Number(id)` 或 `parseInt(id, 10)`。
3. **胶囊锁定期与 Agent 确认边界**：未到期的时光胶囊前端强制剥离正文与媒体仅展示倒计时；「拾光助手」所有写入操作必须由用户显式点击确认按钮后调用真实业务接口。
4. **视觉与布局约定**：页面根节点统一使用 `.notebook`，卡片容器使用 `.paper`，主按钮使用 `.button.primary`；**禁止在 `app.json` 添加 `"style": "v2"`**，`<textarea>` 需包裹在带边框的 `.box` 容器中并与 `placeholder-style` 保持一致行高。

## 4. 运行自动化逻辑测试

无需启动微信开发者工具即可在仓库根目录执行全量前端单测与集成测试：

```bash
node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
```
