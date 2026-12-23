# Week 2 多媒体印记与个人记忆 · 廖子豪

本分支实现 `media/`、印记写入与详情、`memory/`，并接入陈昂雄的检索/推荐、吴家裔的关系与通知服务。统一入口见 [api.md](../api.md)。所有业务请求需要 Bearer JWT，ID 均为十进制字符串，时间按 `Asia/Shanghai`。读取媒体采用短期票据，不要求微信 image/video 组件设置请求头。

## 分支和协作依赖

本地整合基线：develop `979a0d9` + PR #18 `3df5b07` + PR #17 `fd674d3` + 江可妮 `feature/week2-post-jkn-api-confirm` 的 `b18e97e`。整合提交 `4abef09` 保留 develop 的公共 polish-modal，再添加本人的实现与适配。不要把整合进来的组员提交算作本人的新增开发。

- 江可妮：发布/编辑字段沿用暂定契约，媒体读取直接使用后端返回的 URL。总数最多 9 个媒体，其中视频最多 1 个。胶囊创建返回安全元数据，发布后跳到胶囊列表。
- 陈昂雄：复用 `PostVisibility`；列表、搜索、收藏现在由 `PostViews` 输出相同媒体和权限字段。评分发送 `score`，二级回复发送顶层评论的 `parentId`（不创建第三层回复）。日期筛选映射到 `publishedFrom/To`、`eventFrom/To`，评分排序映射 `sort=rating`、热度映射 `tab=hot`；多个 `tagIds` 按全部匹配处理。当前页面使用降序，不把不支持的升序请求静默转成默认排序。
- 吴家裔：好友查询和写入锁复用 `UserLocks` / `UserRelationshipService`；胶囊到期调用 `NotificationService`，类型为 `CAPSULE_UNLOCKED`，targetType 为 `CAPSULE`。聊天公开封面改用带权限复核的媒体 URL；关系可见和私密卡片继续沿用 #17 的标题/作者展示。
- 段晨鸣：记忆馆客户端已对齐收藏筛选字段 `type`。故事集 `canEdit` 只表示修改基本信息，`canEditPosts` 表示整理集内印记；图片封面上传传 `purpose=POST`。
- 周黎：补齐 `AgentSearch` / `AgentRecommendation` 实际查询适配器，草稿预览仍不写库；用户确认后调用 `POST /api/stories`。

## 多媒体上传与读取

`POST /api/files/images`：multipart/form-data，文件字段 `file`，印记及故事集封面额外传 `purpose=POST`，返回 `data: {imageUrl}`。图片支持实际可解码 JPEG/PNG，10 MiB、2000 万像素以内。默认未传 purpose 时保留头像等通用图片的第一周上传方式。

`POST /api/files/videos`：multipart/form-data，字段 `file`，扩展名 `.mp4`、MIME `video/mp4`，不超过 50 MiB。校验 ISO BMFF 顶层容器边界和 ftyp/moov/mdat，不做转码或保证所有编解码器均能在真机播放。返回 `data: {url, videoUrl, imageUrl}`，三个兼容字段值相同。建议前端使用 H.264 MP4。

上传响应的 URL 可直接用于预览，也可传到发布/编辑请求。数据库只存规范化源地址，不存票据。上传者不能引用他人的资产。

`GET /api/files/assets/{key}?ticket=...`：直接返回图片/视频二进制，支持视频 Range（206，非法范围 416）。票据默认 600 秒，可用 `moment.media.ticket-seconds` 设置为 30–3600 秒；仅作为短期读取凭据，不要写入日志或当永久链接收藏。过期后重新请求业务详情获取地址。每次读取复查账号状态、credential_version、对应印记/故事集权限及解锁时间，旧票据也不能绕过取消关注、解除好友、下架和软删除。响应 `Cache-Control: private, no-store`。

受限内容不能使用外部图片或未登记资产；公开旧印记的外部图片引用保留兼容。第一周本站图片可从已有 post_media 关联签发读取票据，不需要重写原数据；旧文件仍须保留在原上传目录。未被绑定过的旧上传文件无法仅凭 URL 认领，请重新上传。

## 发布、编辑、删除和详情

`POST /api/posts` 创建，`PUT /api/posts/{id}` 完整替换可编辑字段，`DELETE /api/posts/{id}` 软删除，`GET /api/posts/{id}` 读取。

```json
{
  "title": "那天的晚霞",
  "content": "和同学一起散步。",
  "media": [
    {"type":"IMAGE","url":"<上传返回的 imageUrl>","sortOrder":0},
    {"type":"VIDEO","url":"<上传返回的 url>","sortOrder":1}
  ],
  "eventDate":"2026-11-24",
  "visibility":"CONNECTIONS",
  "circleId":"2",
  "tagIds":["2"],
  "mood":"开心",
  "campusLocation":"图书馆"
}
```

- title 1–100、content 1–2000 字符；心情最多 30、地点最多 100；标签最多 5 个且必须启用，按字符串 ID 传输。
- media 最多 9 项，type 为 IMAGE/VIDEO，sortOrder 为 0–8 的不重复整数，按排序值写入连续顺序；最多 1 个视频。明确传空 media 表示清空媒体；缺省 media 时兼容第一周 imageUrl。
- eventDate 可空，非空为有效 `yyyy-MM-dd`，不能晚于校园时区今天。回忆统计缺少事件日期时回退到发布日期。
- visibility 为 PUBLIC / CONNECTIONS / PRIVATE，默认 PUBLIC。CONNECTIONS 面向当前关注者或双向好友。圈子关联要求本人为该启用圈子的成员，圈子成员身份本身不额外授予印记读取权。
- 创建/编辑调用敏感词检查；作者身份取 JWT，忽略伪造 userId/status。只有作者能编辑和删除；下架/已删印记不能编辑。

普通创建、编辑、详情及列表元素返回相同结构：

```json
{
  "id":"123","title":"那天的晚霞","content":"和同学一起散步。",
  "author":{"id":"2","nickname":"小光","avatarUrl":null},
  "imageUrl":"<首张图片短期 URL>",
  "media":[{"type":"IMAGE","url":"<短期 URL>","sortOrder":0}],
  "mood":"开心","campusLocation":"图书馆","tags":[{"id":"2","name":"校园"}],
  "commentCount":0,"createdAt":"2026-12-02 15:00:00",
  "eventDate":"2026-11-24","circleId":"2","visibility":"CONNECTIONS","unlockAt":null,
  "ratingAvg":0,"ratingCount":0,"reactionCount":0,"myRating":0,"reactions":[],
  "canEdit":true,"canDelete":true
}
```

## 时间线和年度报告

`GET /api/memories/timeline` 只查询本人当前已发布、已解锁印记。可传 year、month、day、startDate、endDate、tagId；month 需要 year，day 需要年月，日期范围包含两端。

返回 `groups:[{key,year,month,label,items:[Post]}]`、`total`、`availableYears`、`onThisDay:[Post]`、`tagStats:[{id,name,count}]`、`moodStats:[{mood,count}]`、`footprints:[{location,count}]`。groups 按年月倒序，组内按事件日期/发布日期倒序；统计基于当前筛选结果，年份选择与去年今日基于全部可见的本人记录。去年今日匹配校园日期减一年（闰日回退至 2 月 28 日），不混入本年度或其他往年。

`GET /api/memories/annual-report?year=2026`，默认本年。返回 year、postCount、imageCount、videoCount、activeDays、mostActiveMonth（月份字符串或 null）、topTags、topLocations、moodDistribution、interactionsReceived、highlightPost、similarBuddy。

计数按选定年份的本人已解锁印记统计；收到的评论/评分/回响/收藏统计这些印记当前留存的他人互动，不计自己操作，评论排除已删内容。highlightPost 按评论+回响+评分次数选取，再按发布日期和 ID 稳定排序。同频伙伴复用现有公开数据算法，是当前推荐结果，不伪造历史相似度。无数据时计数为 0、数组为空、代表印记和伙伴为 null。

## 时光胶囊

创建印记时增加 `unlockAt:"2099-01-01 08:00:00"`，须为未来时间；eventDate 可选，不再强制填写。返回 `data:{id,title,unlockAt,locked:true}`，不返回正文和媒体。锁定期间，作者详情读取和编辑返回 `403/40303`，其他用户读取为 `404/40401`；作者仍可删除。首页、搜索、故事集、时间线和统计均排除锁定印记。

`GET /api/memories/capsules` 返回本人胶囊数组。锁定项只有 id、title、unlockAt、createdAt、locked、canEdit、canDelete；开启后才补 content、imageUrl、media、eventDate、visibility。到期由服务端时间决定，读取不依赖定时任务是否已运行。已开启胶囊可以修改正文和媒体，但须保留原 unlockAt，不支持重新封存或移除开启时间。

每 60 秒扫描到期胶囊，每批最多 100 条；通知与 capsule_notification 去重标记在同一事务内提交，行锁保证并发调度只通知一次。进程重启后会补发未通知项。删除/下架、账号禁用期间不发送通知。

胶囊应使用未被其他印记或故事集引用的新媒体；锁定胶囊的媒体不能再次拿去发布其他印记或故事集封面。

## 故事集

| 方法 / 路径 | 请求与说明 |
| --- | --- |
| GET `/api/stories` | 本人拥有及当前有效协作的故事集数组 |
| POST `/api/stories` | `{title,description?,coverUrl?,visibility?,postIds?:["1"],collaboratorIds?:["3"]}` |
| GET `/api/stories/{id}` | 按当前权限读取详情 |
| PUT `/api/stories/{id}` | 所有者更新，省略字段保留；显式 null 清空可选字段；postIds 的数组顺序就是编排顺序 |
| DELETE `/api/stories/{id}` | 所有者软删除，返回 data:null |
| POST `/api/stories/{id}/collaborators` | `{userId:"3",role:"EDITOR"}`，只能由所有者邀请当前好友 |
| DELETE `/api/stories/{id}/collaborators` | `{userId:"3"}`，所有者移除 |
| POST `/api/stories/{id}/posts` | `{postId:"1",sortOrder:0}`，新增或移动已有印记，省略 sortOrder 为末尾 |
| DELETE `/api/stories/{id}/posts` | `{postId:"1"}`，移出故事集，不删除原印记 |

title 1–100、description 最多 500 字符，最多 200 条印记、50 位协作者。封面只能用本人本站上传图片。新建和更新会检查敏感词及印记可见性。

详情/写操作返回 `{id,ownerId,owner:{id,nickname,avatarUrl},title,description,coverUrl,visibility,createdAt,updatedAt,collaborators:[{id,userId,nickname,avatarUrl,role}],posts:[Post],postCount,isOwner,canEdit,canManage,canEditPosts}`。印记数组保持编排顺序；只返回当前用户看得见的印记，postCount 为实际返回数量。

所有者能管理基本信息、协作者和删除；仍为好友的 EDITOR 只能添加、移除和排序印记。解除好友后立即失去协作读写权限，公开故事集仍可按公开规则阅读。故事集权限不扩大集内印记权限，协作者也看不到作者的 PRIVATE 印记。第三方只能按 PUBLIC / CONNECTIONS 规则读故事集。

## 错误和验收

- 参数、日期、媒体类型/归属、未启用标签等校验失败：400/40001；媒体归属或操作权限不足：403/40301。
- 胶囊锁定：403/40303（作者），对其他用户隐藏存在性为 404/40401。
- 下架、已删或不可见资源及失效媒体票据：404/40401；超限上传：413/41301；敏感词：422/42201。
- 所有业务返回统一信封；媒体下载返回二进制，不套 JSON。

测试入口：`mvn -f backend/pom.xml verify`；新用例为 `MemoryIntegrationTest`、`MediaHttpIntegrationTest`。MySQL 可设置 `MEMORY_TEST_DB_URL/USER` 和 `MEMORY_HTTP_TEST_DB_URL/USER`，必须为独立 `moment_week2_test_memory_*` / `moment_week2_test_memory_http_*` 库。真实前端客户端验证：在独立本地测试服务启动后运行 `MOMENT_SMOKE_BASE_URL=http://127.0.0.1:18083/api node scripts/week2-live-smoke.cjs`，脚本会创建临时账号和数据，不应连接团队业务库。

自动化验证不代替微信真机：需要组员在开发者工具/真机确认图片与视频组件、合法域名配置、真实网络和页面展示。LLM 实际服务的输出质量仍需配置模型后人工验收，测试中的固定模型响应只验证查询和确认保存链路。

## 数据库升级

备份原库后选择对应路径，不要清库或重放 seed 覆盖业务数据。

1. 新库：`schema.sql` → `seed.sql`。
2. V1 库：仅执行一次 `migrate_v1_to_v2.sql` → `schema.sql` → `migrate_week2_post_memory.sql`；保留旧上传目录。账号 credential_version 和圈子置顶列已在 V1 升级中补齐，不要重复执行对应 ADD COLUMN。
3. 已有 V2 库：若缺 credential_version / joined_after_message_id，先分别执行已有 account / chat 升级；再执行 `schema.sql` → `migrate_week2_post_memory.sql`。关系 pending-key 等独立升级仍按对应模块说明核对。

新的 post-memory 补丁创建媒体登记与胶囊通知去重表，并补齐旧 V2 缺少的 circle_pinned / V1 缺少的圈子外键，可重复运行。schema.sql 的 CREATE IF NOT EXISTS 不会自动给旧表加列，不能只重新执行 schema.sql 就认为完成升级。执行前确认 SQL 中 USE 对应自己的目标库。
