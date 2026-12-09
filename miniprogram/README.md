# Moment Sync 微信小程序端（`miniprogram/`）

原生微信小程序工程，零第三方 UI 框架或运行时依赖，统一采用原创纸张手账视觉规范（`#f7f3e8` 暖米纸底、`#fffdf6` 纸卡、`#4d5146` 墨线描边、`#dce7cf` 鼠尾草绿、`#f2e4ad` 淡姜黄、`#e5987e` 暖珊瑚、深大校徽深红 `#9e2a2b` 印章点缀）。

## 1. 目录结构（V3 分包架构）

为保障小程序主包与单分包远低于微信 2MB 上限，V3 将「校园风物」「个人记忆馆」「拾光助手」拆为三个独立分包，主包保留四个 TabBar 页面及核心基础页；所有风物底图与点位大图均按需从后端 `/uploads/scenery/` 加载，严禁拷贝进小程序本地资源目录。

```text
miniprogram/
├─ app.js                       # V3 宿主启动入口：仅同步装配主包服务，分包通过 getServices() 懒绑定
├─ app.json                     # 四栏 TabBar（时光 / 同频 / 消息 / 我的）+ 3 个 subPackages 分包注册
├─ app.wxss                     # 全局设计变量与公共纸张手账样式
├─ project.config.json          # 微信开发者工具导入配置（touristappid）
├─ config/
│  └─ env.js                    # HTTP API 与 WebSocket (/ws/chat) 基础地址解析与本地覆写
├─ services/
│  ├─ request.js                # 统一 HTTP 请求与图片/视频上传网关（Bearer 注入、ApiResponse 解包、401 联动）
│  ├─ auth.js                   # 登录态存储、当前用户归一化、401 防抖重入锁与原路径回跳
│  ├─ config.js                 # 标签 / 心情 / 地点配置拉取（BIGINT 字符串安全、并发去重与 TTL 缓存）
│  ├─ ws.js                     # WebSocket 实时通信层（纯路径握手 + 首帧 AUTH/AUTH_OK、心跳、指数退避重连与 HTTP 轮询兜底）
│  ├─ unread.js                 # 全局未读计数与「消息」TabBar 角标同步
│  ├─ scenery.js                # 校园风物服务层（点位/地图 URL/共享风物墙/明信片归档/想去同频/Agent 寻景寄语/聊天 POSTCARD 投递）
│  └─ router.js                 # V3 统一路由表与导航器（自动区分四栏 Tab 页、主包页与分包页）
├─ utils/
│  └─ sketchStamp.js            # Canvas 2D 实拍明信片合成引擎（手绘淡彩 / 原图留白 + 印章 + 寄语 + 保存相册）
├─ components/
│  ├─ brand-logo/               # 拾光同频动态品牌图标组件
│  ├─ picker-shared.js          # 配置选择器纯函数逻辑
│  ├─ tag-picker/               # 多选标签组件
│  ├─ mood-picker/              # 单选心情组件
│  └─ location-picker/          # 单选校园地点组件
├─ pages/                       # 主包账号与个人中心（login / register / profile / edit-profile / password / friends / notifications / user-profile）
├─ modules/
│  ├─ post/                     # 【主包】印记模块：首页五栏流、多媒体发布页（含跨分包润色弹窗 placeholder）、详情页
│  ├─ search-comment/           # 【主包】搜索与评论模块：多维检索页、首页搜索条、二级评论面板组件
│  ├─ social/                   # 【主包】「同频」Tab 广场（圈子 / 话题 / 校园搭子含风物约拍预填 / 双人时光线）
│  ├─ chat/                     # 【主包】「消息」Tab 中心（好友单聊 / 群聊 / 实时状态 / 站内通知）
│  ├─ scenery/                  # 【分包】校园风物：双校区手绘地图集章册（album）、共享风物墙（spot-detail）、Canvas 实拍明信片工坊（postcard）
│  ├─ memory/                   # 【分包】个人记忆馆四件套：四维时光轴、记忆故事集（含好友共建）、时光胶囊、年度拾光报告
│  └─ agent/                    # 【分包】「拾光助手」Agent：发布润色弹窗组件、智能对话页（支持当季寻景推荐卡片）
└─ tests/
   ├─ host-foundation.test.cjs  # 第一周宿主公共层、选择器组件与全量清单/相对路径导入完整性测试
   ├─ week2-foundation.test.cjs # 第二周 V2 四栏底座、WS/未读、记忆馆四件套与拾光助手确认闭环测试
   └─ week3-scenery.test.cjs    # 第三周 V3 分包隔离、校园风物服务层、POSTCARD 消息载荷与路由导航测试
```

## 2. 本地运行与调试

1. 启动本地 MySQL 与 `backend/` Spring Boot 服务（默认监听 `http://localhost:8080`）。
2. 打开**微信开发者工具**，选择「导入项目」，目录指向本仓库下的 `miniprogram/` 目录（工程内置 `touristappid` 测试配置并关闭开发期域名强校验）。
3. 如需在真机或局域网联调自定义后端地址，可在开发者工具 Console 执行：
   ```js
   wx.setStorageSync('moment_sync_api_base_url', 'http://<你的局域网IP>:8080/api')
   ```
   WebSocket 地址会自动从 API 地址派生为 `ws://<你的局域网IP>:8080/ws/chat`，风物底图与点位大图会自动按该域名 origin 拼接 `/uploads/scenery/...`。切勿将个人局域网 IP 或真实密钥提交入库。

## 3. 前端编码与协作规范

1. **分包隔离与统一服务调用**：主包禁止同步 `require()` 任何分包目录内的 JS；所有页面统一通过 `const { getServices } = require('.../app')` 获取 `{ auth, http, config, router, ws, unread, scenery }`；主包引用分包自定义组件必须声明 `componentPlaceholder`。
2. **体积控制**：严禁将 `backend/uploads/scenery/` 下的手绘地图或点位大图复制到 `miniprogram/assets/`；TabBar 图标保持 ≤ 40KB。
3. **BIGINT 字符串安全**：后端所有 64 位主键（`postId`、`spotId`、`postcardId`、`conversationId`、`userId` 等）全链路保持字符串传递与比对，严禁调用 `Number(id)` 或 `parseInt(id, 10)`。
4. **胶囊锁定期与 Agent 确认边界**：未到期的时光胶囊前端强制剥离正文与媒体仅展示倒计时；「拾光助手」所有写入操作必须由用户显式点击确认按钮后调用真实业务接口。
5. **视觉与布局约定**：页面根节点统一使用 `.notebook`，卡片容器使用 `.paper`，主按钮使用 `.button.primary`；**禁止在 `app.json` 添加 `"style": "v2"`**，`<textarea>` 需包裹在带边框的 `.box` 容器中并与 `placeholder-style` 保持一致行高。

## 4. 运行自动化逻辑测试

无需启动微信开发者工具即可在仓库根目录执行全量前端单测与集成测试：

```bash
node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
```
