# Week 3 后端分工

## 周黎 · 地基、拾光助手风物技能与后台 AI

地基放在 `database/`、`scenery/SceneryJson.java` 和静态资源控制器，助手放在 `agent/`，后台 AI 放在 `admin/`。周黎负责开工前置和智能接口，不改风物查询、发帖和聊天类。

- 执行并维护 `week3_scenery_migration_and_seed.sql`，把四张风物表、`post.scenery_spot_id` 和 20 条种子同步进 `schema.sql` 和 `seed.sql`，让全新库、H2 测试库和现有库都能直接用。统一提供 `SceneryJson` 解析工具，避免 H2 的 JSON 列带外层引号。
- 提供 `GET /uploads/scenery/**`，放行静态资源，按扩展名返回 MIME 并设置缓存，校验路径穿越。20 张封面和两张底图不进入小程序包。
- 实现当季寻景和明信片寄语两个接口。当季寻景按校区和月份给候选，模型选出 1 到 3 个点位；寄语返回 3 条。模型未配置、超时或返回异常时都读取本地点位和 `fallback_quotes_json` 兜底，`source` 标为 `FALLBACK`。给 `ModelClient` 加 5 秒超时重载，只给风物技能用。
- 实现后台运营日报和举报 AI 建议。统计指标由数据库计算，模型只写摘要、建议和风险等级；模型失败时用统计结果和关键词规则兜底，不能返回 5xx。举报建议只读，不自动处置。
- 在 `docs/api.md` 补接口索引，各线详细字段放 `docs/modules/week3-*.md`，最后统一链接。

### 周黎的测试和联调

- 助手测试覆盖模型未配置、超时、返回非法 ID，以及兜底仍返回 3 条寄语。
- 静态资源测试覆盖底图、封面、404 和路径穿越。后台 AI 在没有模型时也必须返回 `FALLBACK`。
- 先确认陈昂雄的风物字段，再给前端响应示例。

## 陈昂雄 · 风物发现、共享风物墙与同频心愿

风物查询和风物墙放在 `scenery/` 新建的 `ScenerySpot*`、`SceneryFeed*`，心愿放在 `SceneryWish*`。陈昂雄负责 C 端查询，不改 `post/`、`media/`、`chat/`、`notification/`。

- 实现风物列表和详情。列表支持校区、分类、月份和当季筛选，返回点位的赏期、坐标、封面、当前用户的 `stamped`/`wished` 以及印章、心愿、明信片数量；详情补 `fallbackQuotes`。列表和详情用聚合查询，不要逐点位查计数。
- 实现点位共享内容流，支持 `scope=mine`、`public`、`postcards`。`public` 的印记复用现有三级可见性，明信片只放行公开或本人；`mine` 包含本人私密内容，但排除下架印记和未解锁胶囊。印记复用 `PostViews` 取首图和互动数。
- 实现想去和取消想去。POST 幂等写入，`targetMonth` 可选，并把 `notified` 重置；DELETE 幂等删除。返回想去人数和同频用户。
- 同频用户取同样标记该点位想去、状态为 `ACTIVE` 的人，排除自己，复用 `SimilarityService` 的百分比并取前 10。没有公开数据时可以为 0 分，但不能返回没标记该点位的人。
- 测试重点是作者、好友、关注者和无关系用户四种身份看到的图墙不同，重复标记想去不产生重复行。

## 廖子豪 · 集章、明信片与发帖联动

印章和明信片放在 `scenery/SceneryStamp*`、`SceneryPostcard*`，发帖扩展沿用 `post/`，图片校验在 `media/MediaAssets`。廖子豪负责所有写入印章和明信片的路径，不改风物查询、聊天、通知和助手。

- 实现集章服务，用 `INSERT IGNORE` 写 `scenery_stamp`。只有首次插入成功才返回 `newlyUnlockedStamp`，重复打卡返回 `null`。它和发帖、明信片保存在同一事务里。
- 给发帖请求增加可选 `scenerySpotId`，创建时校验点位并写关联，编辑时不改这个字段。首次关联成功后点亮印章，并在发布响应顶层返回 `newlyUnlockedStamp`。`PostResponse` 增加 `scenerySpotId`，详情页用它回链风物墙。
- 发布响应不要包成嵌套对象。前端现有的 `createPost` 直接从顶层读 `id`，包一层会让发布页认为返回数据异常。
- 实现明信片保存和我的明信片列表。保存时校验点位、图片归属、寄语和可见性，和集章在同一事务，返回 `postcard` 与 `newlyUnlockedStamp`。图片校验只确认归属和类型，不要把 `purpose` 改成 `POST`，否则匿名读取图片会 404。
- 测试覆盖重复打卡只盖一次、发帖和明信片首次点亮、引用他人图片返回 403、私密明信片只在本人列表出现，以及编辑帖子不清空风物关联。

## 吴家裔 · 聊天 POSTCARD、花期提醒与后台风物治理

聊天和通知沿用 `chat/`、`notification/`，花期提醒和后台风物库放在 `scenery/` 新建类。吴家裔负责聊天明信片、花期提醒和后台风物治理，不改 `post/`、风物查询、明信片写入和 `agent/`。

- 在聊天发送里增加 `POSTCARD`。校验 `postcardId` 属于发送者，再按明信片和点位重新拼出 JSON 入库。`ChatRendering` 对它保留 `content` 原文，不要像 `POST_CARD` 那样清空。
- 现有 `POST_CARD` 是印记分享卡，继续保留原有校验和预览。聊天室按 `messageType` 区分两种卡片，不能合并。WebSocket 发送仍走现有消息服务，不另写协议。
- 增加 `SCENERY_BLOOM` 通知类型和 `SCENERY_SPOT` 目标。定时扫描没有提醒过的心愿，按目标月份或点位赏期判断是否当月提醒。发送前先更新 `notified`，只有更新成功才发通知，保证重跑和并发不重复。
- 实现后台风物库增删改查。列表支持关键词、校区、分类和分页；新建和编辑校验字段；删除前检查印章、明信片和帖子引用，有引用返回 409。写操作接现有 `AdminAudit`，权限沿用 `/api/admin/**`。
- 测试覆盖伪造他人明信片被拒、旧 `POST_CARD` 回归、花期提醒重复执行、非管理员 403、被引用点位删除 409。

## 开发与验收

1. 开工先确认 `newlyUnlockedStamp`、风物墙 `scope`、`POSTCARD` 的 JSON 和后台风物字段。周黎先合入地基，其余三人按本文先写接口和单测，联调时再换成真实表。合入顺序为地基、风物发现、集章与明信片、聊天与治理、Agent；后合入的人从最新 `develop` rebase 一次。
2. 风物墙用作者、好友、关注者和无关系用户四种身份验证。发帖和明信片要确认首次点亮返回 `newlyUnlockedStamp`，第二次返回 `null`，`scenery_stamp` 只有一行。
3. 聊天先测文字和旧 `POST_CARD`，再测 `POSTCARD`，检查 HTTP 历史、WebSocket 帧和会话列表一致。Agent 分别配置和不配置 `LLM_API_KEY`，未配置、超时和非法返回都要走兜底。静态资源检查底图、封面、404 和路径穿越。
4. 每人负责自己接口的请求和响应示例，ID 按字符串传输。测试放在 `backend/src/test/java/com/momentsync/` 对应包下，交付前跑后端测试和构建，再和小程序、管理后台一起验收。
