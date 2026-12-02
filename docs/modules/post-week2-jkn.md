# 第二周 · 江可妮前端交付说明

- 交付分支：`feature/week2-post-jkn`（基于 `develop` 的 `7320348`）
- 开发位置：`miniprogram/modules/post/`、`miniprogram/modules/search-comment/`
- 对应任务：[Week2前端分工](../tasks/Week2前端分工.md)「江可妮 · 多媒体印记升级、首页五栏流、多维检索与互动体系」
- 后端对接：廖子豪（多媒体发布/编辑/删除）、陈昂雄（五栏流/搜索/评分/回响/二级评论）

## 1. 本周完成内容

### 1.1 多媒体与发布编辑升级（`modules/post/`）

- `components/media-picker/`：升级为最多 9 个媒体文件，支持图片与 MP4 视频选择、预览、上移/下移排序、删除；保留第一周单图事件结构（`multi=false` 时只发 `{path,size}`），`multi=true` 时追加 `media` 数组。
- `pages/publish/`：
  - 历史事件日期、三档可见范围（`PUBLIC / CONNECTIONS / PRIVATE`）、关联圈子、时光胶囊开关与未来开启时间。
  - 复用同一页面支持编辑模式（`pages/publish/index?id=xxx`），调用 `PUT /api/posts/{id}`；新建走 `POST /api/posts`。
  - 拾光润色入口：调用 `POST /api/agent/polish` 展示建议，用户点击「采用并回填」后才写入草稿，符合 Agent 安全闭环。
  - 本地草稿箱：未发布内容自动存入 `moment_sync_post_draft`，发布成功后清除。
  - 上传缓存：同一本地路径在整个会话内只上传一次，失败重试不会重复产生媒体文件。
- 新增 `services/week2-model.js`：第二周纯函数模型层（媒体归一化、可见性/日期/胶囊校验、五栏 tab、高级检索条件、评分/举报/二级回复参数、评论归一化），全部按 BIGINT 字符串处理。
- `services/client.js` 扩展：`listFeed`、`loadResonances`、`getPostV2`、`updatePost`、`deletePost`、`ratePost`、`toggleReaction`、`submitReport`、`uploadMedia`、`loadCircles`、`polish`。

### 1.2 首页五栏流与高级检索

- `pages/home/`：新增五维切换栏（`最新/关注/同频推荐/热门/圈子`，`GET /api/posts?tab=...`）与顶部「时光共振」聚光条（`GET /api/social/resonances`），保留品牌栏、搜索入口与发布按钮。共振接口失败时静默降级，不阻塞首页流。
- `pages/search/`（`modules/search-comment/`）：新增高级筛选抽屉，支持发布日期与事件日期区间、心情、地点、媒体类型、圈子、按评分/热度/最新排序（`GET /api/posts/search`）。空条件自动过滤，日期区间顺序校验。

### 1.3 详情页互动增强

- `pages/detail/`：多图宫格预览与视频播放、1–5 星评分条（`PUT /api/posts/{id}/rating`）、四种时光回响贴纸与收藏切换（`POST/DELETE /api/posts/{id}/reactions`）、内容举报弹窗（`POST /api/reports`）、本人印记编辑与删除二次确认。
- `components/comment-panel/`：支持二级楼中楼回复（`parentCommentId / replyToUserId`）、本人删除评论（`DELETE /api/comments/{commentId}`）、评论举报（`POST /api/reports`，通过 `report` 事件上抛给详情页）。

## 2. 接口契约与联调约定

截至 2026-12-02，develop 已合入 PR #13/#14/#15/#16，但**本模块依赖的第二周后端大部分仍未落地**：廖子豪（视频上传、发布/编辑、可见性）与陈昂雄（五栏流、搜索、评分、回响、二级评论）的第二周接口尚无 PR，`docs/api.md` 第 2 节仍为契约大纲（只有路径与方法）。因此下表除「举报」外仍按前端暂定字段实现，待对应后端 owner 确认后同步到 `docs/api.md`，前端只需改适配层。

唯一已确定的字段是**举报**：周黎在 PR #16 中已实现 `POST /api/reports`，请求体 `{targetType, targetId, reason}` 与本前端暂定值一致，且其接口文档明确「举报提交参考 Week 2 印记前端」，本项无需改适配层。

| 能力 | 路径 | 前端提交字段 | 后端状态 |
| --- | --- | --- | --- |
| 视频上传 | `POST /api/files/videos` | form-data `file`，返回 `data.imageUrl`（兼容 `data.url`） | 待廖子豪确认 |
| 发布/编辑 | `POST /api/posts`、`PUT /api/posts/{id}` | `{title, content, imageUrl, media:[{type,url,sortOrder}], mood, campusLocation, tagIds, eventDate, visibility, circleId, unlockAt}` | 待廖子豪确认 |
| 五栏流 | `GET /api/posts` | `?tab=latest/following/similar/hot/circle&page&pageSize` | 待陈昂雄确认 |
| 共振 | `GET /api/social/resonances` | 响应 `{items:[{id,title,count,postIds}]}` 或数组 | 待陈昂雄确认 |
| 评分 | `PUT /api/posts/{id}/rating` | `{rating: 1..5}` | 待陈昂雄确认 |
| 回响/收藏 | `POST/DELETE /api/posts/{id}/reactions` | `{type: RESONATE/WARM/FUNNY/CHEER/FAVORITE}` | 待陈昂雄确认 |
| 举报 | `POST /api/reports` | `{targetType: POST/COMMENT, targetId, reason}` | **已确定**：周黎 PR #16，见 [举报与处理](week2-circle-admin-agent.md#举报与处理) |
| 二级回复 | `POST /api/posts/{id}/comments` | `{content, parentCommentId, replyToUserId}` | 待陈昂雄确认 |
| 删评 | `DELETE /api/comments/{commentId}` | 无请求体 | 待陈昂雄确认 |
| 高级检索 | `GET /api/posts/search` | `keyword, startDate, endDate, eventStartDate, eventEndDate, tagId/tagIds, mood, campusLocation, mediaType, circleId, sortBy, sortOrder, page, pageSize` | 待陈昂雄确认 |

> 注意：PR #14 只补了账号/好友/聊天/通知字段，PR #16 补了圈子/治理/助手字段，**都没有覆盖上表廖子豪、陈昂雄负责的部分**，不要据这两份 PR 断言印记接口已确定。

兼容策略：所有新增方法在旧接口不可用时均降级到第一周实现（`listFeed→listPosts`、`getPostV2→getPost`、`uploadMedia→uploadImage`、`advancedSearch→search`），保证 develop 上的旧后端仍能跑通主流程。

## 3. 测试与验收

- 提交前在仓库根目录运行：
  ```bash
  node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs
  ```
  结果：**53/53 通过**（宿主 7 + 印记第一周 16 + 印记第二周 11 + 搜索评论第一周 16 + 搜索评论第二周 3）。
- 新增测试文件：`post-week2.test.cjs`、`interaction-week2.test.cjs`；第一周既有测试未改动，通过兼容层保持全绿。
- JS/JSON 语法检查通过，`app.json` 注册页面文件齐全。
- 待联调/真机验收：视频上传与播放、多图排序、评分与回响计数、二级评论与删评、举报弹窗、胶囊未到期锁内容、五栏流与共振条真实数据。

## 4. 未做的事

- 未改动 `app.json`：本次编辑页复用 `publish/index?id=xxx`，没有新增需要注册的二级页面，符合分工文档「新增页面在合入 develop 时再追加」的约定。
- `polish-modal` 组件：段晨鸣的 PR #13 已合入 develop，develop 的 `publish` 页已改为 `<polish-modal />` 接入。本交付分支基于 develop `7320348`（PR #13 之前），本周用接口调用 + 自绘确认弹窗实现同一安全闭环；合入 develop 时需处理 `pages/publish/` 冲突并改用公共组件，届时删除本分支自绘弹窗即可，不改接口调用。
- 未触碰其他成员目录（账号/聊天/同频/记忆馆/后台）。
