# 第二周 · 江可妮前端交付说明

- 交付分支：`feature/week2-post-jkn-backend-adapter`（基于 `feature/week2-post-jkn-api-confirm`，对齐廖子豪 PR #19 / 陈昂雄 PR #18 后端字段）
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

截至 2026-12-02，廖子豪的草稿 PR #19 已实现第二周印记/媒体接口并给出最终字段，其整合分支包含本前端 `b18e97e` 及陈昂雄 PR #18 的检索/互动接口。下表为**已对齐后端实现的字段**（适配见本分支 `feature/week2-post-jkn-backend-adapter`）。PR #19 是整合验收草稿、明确暂不合并，正式合并顺序需团队协调。

| 能力 | 路径 | 前端提交字段 | 后端依据 |
| --- | --- | --- | --- |
| 视频上传 | `POST /api/files/videos` | form-data `file` + `purpose=POST`，返回 `data.url`（含 `videoUrl/imageUrl` 兼容字段） | [廖子豪契约](week2-post-memory-lzh.md#多媒体上传与读取) |
| 发布/编辑 | `POST /api/posts`、`PUT /api/posts/{id}` | `{title, content, media:[{type,url,sortOrder}], eventDate, visibility, circleId, tagIds, mood, campusLocation}`；胶囊另带 `unlockAt`，返回 `locked` 时跳胶囊列表 | 同上「发布、编辑、删除和详情」 |
| 五栏流 | `GET /api/posts` | `?tab=latest/following/similar/hot/circle&page&pageSize` | PR #18（陈昂雄） |
| 共振 | `GET /api/social/resonances` | 实际响应 `{items:[{kind,label,eventDay,postCount,userCount}]}`；前端归一化为 `{id,title,count,kind,label,eventDay,postIds}`，**无 postIds 时降级到带地点/日期的检索聚合列表** | PR #18（陈昂雄） |
| 评分 | `PUT /api/posts/{id}/rating` | **`{score: 1..5}`**（原暂定 `rating` 已改） | PR #18（陈昂雄） |
| 回响/收藏 | `POST/DELETE /api/posts/{id}/reactions` | 添加：`POST` body `{type}`；取消：`DELETE` 把 **`?type=...` 放进 URL**（后端从 query 读取，DELETE body 不生效）；type 取值 `RESONATE/WARM/FUNNY/CHEER/FAVORITE` | PR #18（陈昂雄） |
| 举报 | `POST /api/reports` | `{targetType: POST/COMMENT, targetId, reason}` | **已确定**：周黎 PR #16，见 [举报与处理](week2-circle-admin-agent.md#举报与处理) |
| 二级回复 | `POST /api/posts/{id}/comments` | **`{content, parentId}`**（顶层评论 ID，不产生第三层；原 `parentCommentId/replyToUserId` 已改） | 廖子豪契约「协作」 |
| 删评 | `DELETE /api/comments/{commentId}` | 无请求体 | PR #18（陈昂雄） |
| 高级检索 | `GET /api/posts/search` | 日期映射 `publishedFrom/To`、`eventFrom/To`；评分排序 `sort=rating`、热度 `tab=hot`；升序不支持 | 廖子豪契约「协作」 |

适配要点（相对上一交付分支）：图片/视频上传加 `purpose=POST`；评分用 `score`；回复用顶层 `parentId`；检索日期与排序参数改名并拒绝升序；编辑回填媒体复用已上传 URL、已开启胶囊保留原 `unlockAt`；创建返回 `locked` 时跳胶囊列表；评论模块两处 `../../post` 路径改为 `../../../post`。PUBLIC/CONNECTIONS/PRIVATE 的可见性以廖子豪 `PostViews` 输出为准，媒体 URL 为短期票据，不缓存为永久链接。

兼容策略：所有新增方法在旧接口不可用时均降级到第一周实现（`listFeed→listPosts`、`getPostV2→getPost`、`uploadMedia→uploadImage`、`advancedSearch→search`），保证 develop 上的旧后端仍能跑通主流程。

## 2.1 联调修复记录（PR #18 / #19）

针对 2026-12-02 联调反馈，本分支修复三处属于本模块的缺陷：

1. **举报弹窗误关闭**：`pages/detail/index.wxml` 的举报弹窗容器原用 `catchtap="onReportCancel"`，点击原因输入框即触发取消。改为 `catchtap="onReportDialogTap"`（空函数，仅阻止冒泡到遮罩的 `bindtap`）。印记举报（`onReport`）与评论举报（`onReportComment`）共用此弹窗，一处修复覆盖两条流程。
2. **回响取消报「缺少回响类型」**：`toggleReaction` 原把 `type` 放在 DELETE 请求体，后端从 URL query 读取。改为 `DELETE /posts/{id}/reactions?type=WARM|FAVORITE` 且不传 body；添加回响仍走 `POST` body。
3. **时光共振点击停留在首页**：后端共振仅返回 `{kind,label,eventDay,postCount,userCount}`、无 `postIds`，原 `postIds` 为空即 `return`。前端保留 `label/kind/eventDay`，有 `postIds` 时进第一条详情；无 `postIds` 时降级跳搜索页并按 `campusLocation`（或话题关键字）+ `eventStartDate/eventEndDate` 过滤，展示聚合列表。是否改为进单条详情/专门聚合页仍待前后端确认，当前为不改动后端的可用降级。

> 不属于本模块、需其他成员处理的联调项：同频同学卡片跳他人主页与双人时光线入口、校园搭子表单时间格式与招募详情入口、小程序圈子置顶/移出/圈内举报处理入口、管理后台话题管理与印记列表新筛选项（均属吉虹颖 social/admin 前端及对应后端）；圈内已处理举报列表查询不到的后端排查属圈子后端 owner。

## 3. 测试与验收

- 提交前在仓库根目录运行：
  ```bash
  node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs
  ```
  结果：**57/57 通过**（宿主 7 + 印记第一周 16 + 印记第二周 15 + 搜索评论第一周 16 + 搜索评论第二周 3）。
- 新增测试文件：`post-week2.test.cjs`、`interaction-week2.test.cjs`；第一周既有测试未改动，通过兼容层保持全绿。联调修复补充 4 条用例：回响添加/取消的参数位置、举报弹窗容器事件绑定与两种举报入口、共振字段归一化与无 postIds 降级跳转。
- JS/JSON 语法检查通过，`app.json` 注册页面文件齐全。
- 待联调/真机验收：视频上传与播放、多图排序、评分与回响计数、二级评论与删评、举报弹窗、胶囊未到期锁内容、五栏流与共振条真实数据。

## 4. 未做的事

- 未改动 `app.json`：本次编辑页复用 `publish/index?id=xxx`，没有新增需要注册的二级页面，符合分工文档「新增页面在合入 develop 时再追加」的约定。
- `polish-modal` 组件：段晨鸣的 PR #13 已合入 develop，develop 的 `publish` 页已改为 `<polish-modal />` 接入。本交付分支基于 develop `7320348`（PR #13 之前），本周用接口调用 + 自绘确认弹窗实现同一安全闭环；合入 develop 时需处理 `pages/publish/` 冲突并改用公共组件，届时删除本分支自绘弹窗即可，不改接口调用。
- 未触碰其他成员目录（账号/聊天/同频/记忆馆/后台）。
