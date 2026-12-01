# Week 2 前端分工

第二周小程序 V2 四栏底座（`时光 / 同频 / 消息 / 我的`）、WebSocket 与未读角标公共层、个人记忆馆四件套（`miniprogram/modules/memory/`）以及「拾光助手」Agent 前端（`miniprogram/modules/agent/`）已先行落地并完成逻辑测试。请各前端成员从最新 `develop` 拉取代码后切个人 `feature/` 分支并行开发，并与对应后端同学按 [第二周完整方案](../第二周完整功能与前后端任务方案.md) 和 [API 文档](../api.md) 对齐字段与联调。

## 段晨鸣 · V2 宿主底座、实时通信公共层、个人记忆馆四件套与拾光助手

开发位置为 `miniprogram/app.*`、`miniprogram/config/env.js`、`miniprogram/services/`、`miniprogram/modules/memory/`、`miniprogram/modules/agent/`，以及 `modules/social/pages/hub/`、`modules/chat/pages/inbox/` 的四栏 Tab 宿主入口。

- **V2 四栏宿主与通信公共层**：完成 `app.json` 四栏 TabBar 升级（`时光 / 同频 / 消息 / 我的`）、`env.js` WebSocket 地址派生、`services/ws.js`（纯 `/ws/chat` 握手 + 首帧 `AUTH` 等 `AUTH_OK` 后激活心跳、40101/40302 鉴权终止、指数退避重连与 HTTP 轮询兜底）、`services/unread.js`（对齐 `CHAT_UNREAD_COUNT`/`NOTIFICATION_UNREAD_COUNT` 权威推送、`GET /api/notifications/unread-count`、无请求体 `PUT /api/notifications/read-all` 及 TabBar `99+` 角标同步）及 `services/router.js` V2 路由表。
- **个人记忆馆四件套（对接后端廖子豪）**：
  - 四维时光轴（`modules/memory/pages/timeline/`）：年月/日期区间筛选、「去年今日」卡片、心情统计分布条、校园足迹与收藏回响四视图，对接 `GET /api/memories/timeline` 与 `GET /api/memories/favorites`。
  - 记忆故事集与好友共建（`stories/`、`story-detail/`、`story-editor/`）：创建/编辑/删除故事集、封面上传、可见性设置、收录/移出印记与邀请/移出好友协作者，对接 `/api/stories/*` 与 `GET /api/friends`。
  - 时光胶囊（`capsules/`）：未到期胶囊严格封存（仅展示标题、开启时间与倒计时，强制隐藏正文与媒体），到期后可点击查看印记详情，对接 `GET /api/memories/capsules`。
  - 年度拾光报告（`annual-report/`）：按年份翻页手账卡片，展示记录与媒体统计、常去地点、常用标签、心情底色、互动统计、年度代表印记与同频伙伴，对接 `GET /api/memories/annual-report`。
  - 已在 `pages/profile/` 首页挂载「拾光记忆馆」2×2 入口宫格与「拾光助手」快捷卡片。
- **「拾光助手」Agent 前端（对接后端周黎）**：
  - 发布页润色弹窗组件（`modules/agent/components/polish-modal/`）：已接入 `modules/post/pages/publish/`，调用 `POST /api/agent/polish` 展示润色文案、推荐标签/心情/圈子与合规提示，仅在用户主动点击「采用并回填」时回写草稿。
  - 智能助手对话页（`modules/agent/pages/chat/`）：已在首页工具栏与个人中心挂载入口，调用 `POST /api/agent/chat` 展示自然语言检索卡片、同频同学推荐卡片与故事集草稿确认卡；严格遵守“不自动写库”，用户点击「确认创建故事集」才调 `POST /api/stories`，点击「确认关注」才调 `POST /api/users/{id}/follow`。

## 江可妮 · 多媒体印记升级、首页五栏流、多维检索与互动体系

开发位置为 `miniprogram/modules/post/` 与 `miniprogram/modules/search-comment/`。**后端对接：廖子豪（多媒体发布/编辑/删除）与陈昂雄（首页五栏流/多维搜索/评分/回响/二级评论）**。

- **多媒体与发布编辑升级（`modules/post/`）**：
  - 升级 `media-picker` 与 `pages/publish/`，支持最多 9 张图选择/排序/删除及 MP4 短视频上传（`POST /api/files/videos`），新增历史事件日期、三级可见性（`PUBLIC / CONNECTIONS / PRIVATE`）、关联圈子与时光胶囊开关（设定未来开启时间）；保留现有 `<polish-modal />` 润色接入点。
  - 补齐本人印记编辑（`PUT /api/posts/{id}`）与删除二次确认（`DELETE /api/posts/{id}`）。
- **首页五栏流与高级检索（`modules/post/pages/home/`、`modules/search-comment/pages/search/`）**：
  - 在首页接入五维切换栏（`最新 / 关注 / 同频推荐 / 热门 / 圈子`，`GET /api/posts?tab=...`）与顶部「时光共振」聚光条（`GET /api/social/resonances`）；保留顶部 `<brand-logo />` 与「✨ 拾光助手」按钮。
  - 扩展搜索页高级筛选抽屉：支持关键词、发布/事件日期区间、标签、心情、地点、媒体类型、圈子组合筛选与按评分/热度排序（`GET /api/posts/search`）。
- **详情页互动增强（`modules/post/pages/detail/`、`modules/search-comment/components/comment-panel/`）**：
  - 新增 1～5 星评分条（`PUT /api/posts/{id}/rating`）、四种时光回响贴纸与收藏按钮（`POST / DELETE /api/posts/{id}/reactions`）、内容/评论举报弹窗（`POST /api/reports`）。
  - 升级评论面板支持二级楼中楼回复（`parentCommentId` / `replyToUserId`）与本人删除评论（`DELETE /api/comments/{commentId}`）。

## 郑凯柔 · 账号扩展、好友关系、即时聊天与站内通知中心

开发位置为 `miniprogram/pages/`（登录/注册/改密/资料/好友/他人主页）与 `miniprogram/modules/chat/`（`消息` Tab）。**后端对接：吴家裔**。

- **账号与关系页（`miniprogram/pages/`）**：
  - 新增注册页（`POST /api/auth/register`）、修改密码页（`PUT /api/users/me/password`）、编辑个人资料与兴趣标签页（`PUT /api/users/me/profile`），并处理 `DISABLED` 被禁账号的明确提示。
  - 在 `pages/profile/` 上保留已接入的「拾光记忆馆」2×2 宫格，补充关注数/粉丝数/好友数入口与资料设置入口；新增关注/粉丝/好友列表、好友申请审批页（`/api/friends/*`）以及他人公开主页（`pages/user-profile/index`，展示公开印记、加权同频度卡片、关注/加好友/发起私信按钮，已预留路由 `router.ROUTES.USER_PROFILE`）。
- **即时通讯与通知中心（`miniprogram/modules/chat/`）**：
  - 基于宿主已建好的 `modules/chat/pages/inbox/index` Tab 入口、公共 `services/ws.js` 和 `services/unread.js`，完善会话列表点击进入聊天页（`modules/chat/pages/room/index`）、选择好友拉群聊（`POST /api/chats/conversations`）及群设置（改名、邀人、移人、退群）。
  - 实现聊天页消息流（文字、图片、印记卡片）、历史分页加载、WebSocket 实时收发及断线自动走 `POST /api/chats/conversations/{id}/messages` HTTP 兜底。
  - 完善四类站内通知分类切换（互动 / 社交 / 系统 / 胶囊）与点击跳转对应印记、胶囊或好友申请页。

## 吉虹颖 · Vue 3 管理后台大屏治理与「同频」广场业务页

开发位置为 `admin-web/` 与 `miniprogram/modules/social/`（`同频` Tab）。**后端对接：周黎（后台大屏与治理、圈子与圈主、话题）与陈昂雄（同频推荐、共振、双人时光线、校园搭子）**。

- **Vue 3 管理后台全平台治理与 ECharts 大屏（`admin-web/`）**：
  - 引入 ECharts，对接 `GET /api/admin/dashboard` 完成核心指标卡片与六类图表（近 7 日发布/互动折线图、媒体占比饼图、热门话题/标签柱状图、圈子活跃榜、心情分布图、举报处理统计）。
  - 补齐用户管理（查询与禁用/恢复启用）、印记管理（多条件筛选、下架/恢复上架/删除）、评论检索与删除、话题与圈子管理、举报审核工作台、动态敏感词库增删查以及审计日志查询，延续现有纸张手账视觉风格。
- **「同频」广场业务扩展（`miniprogram/modules/social/`）**：
  - 基于宿主已建好的 `modules/social/pages/hub/index` 三栏骨架，补齐圈子列表/创建圈子/圈子详情与圈主管理面板（资料编辑、置顶/移出印记、圈内举报处理，`/api/circles/*`）。
  - 实现同频话题聚合页（`GET /api/topics/{tagId}`）、校园搭子招募发布与报名页（`/api/buddies/*`，联动郑凯柔的私信/拉群入口）及好友/互关专属「双人时光线」（`GET /api/social/dual-timeline/{otherUserId}`）。

## 开发与联调约定

1. **避免 `app.json` 冲突**：四栏 TabBar 与个人记忆馆、拾光助手的 15 个页面均已注册完成。新增二级业务页时，建议按 `services/router.js` 中的预留路径约定建目录，最后在 PR 合入 `develop` 时再把新页面路径追加到 `app.json.pages` 末尾。
2. **禁止加 `"style": "v2"`**：`miniprogram/app.json` 保持当前无 `"style": "v2"` 配置，防止微信默认样式压窄手账风格通栏按钮。
3. **统一公共层调用**：禁止私自硬编码后端地址或模拟假数据；统一通过 `const { getServices } = require('.../app')` 获取 `{ auth, http, config, router, ws, unread }`。
4. **BIGINT 字符串安全**：全链路禁止对后端主键调用 `Number()` / `parseInt()`。
5. **协作者与印记编排联调提示**：`modules/memory/services/client.js` 中 `DELETE /api/stories/{id}/collaborators` 携带 `{ userId }`，`DELETE /api/stories/{id}/posts` 携带 `{ postId }`，联调时请与廖子豪核对请求体或路径参数约定。
6. **提交前必跑测试**：提交 PR 到 `develop` 前先在仓库根目录运行全量前端测试：
   ```bash
   node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
   ```
