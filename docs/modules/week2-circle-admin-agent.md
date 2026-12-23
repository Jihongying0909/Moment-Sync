# Week 2 圈子、管理后台与拾光助手 API

负责人为周黎。圈子、话题、举报、后台治理、大屏和助手接口已在分支实现。助手的真实检索、同频推荐和故事集保存待联调。原有后台查询与基础统计见[管理后台接口](../api.md#管理后台接口)。

圈子和后台的路径、页面字段参考 [PR #15](https://github.com/Jihongying0909/Moment-Sync/pull/15)。举报提交参考 [Week 2 印记前端](https://github.com/Jihongying0909/Moment-Sync/blob/fef324aca1064e3238c97d59f19bad8db6aea19a/miniprogram/modules/post/services/week2-model.js)，助手沿用 [小程序 Agent 客户端](../../miniprogram/modules/agent/services/client.js)。

## 通用约定

- 所有接口需携带 Bearer JWT。后台接口要求启用的全站管理员。圈务接口要求当前圈子的 `OWNER` 或 `MANAGER` 成员角色，由服务端按请求时的成员关系判断。
- 成功使用 HTTP `200`，外层为 `{"code":0,"message":"success","data":...}`。下文简写的响应均为 `data`。所有 ID 使用十进制正整数字符串，时间为 `yyyy-MM-dd HH:mm:ss`，日期为 `yyyy-MM-dd`。
- 分页沿用[后台分页约定](../api.md#分页)，默认 `page=1&pageSize=20`。列表返回 `{items,total,page,pageSize}`，空列表的 `items` 为 `[]`。详情内嵌的 `posts` 使用同样的查询参数，保留顶层 `posts: []`，另返回 `total`、`page`、`pageSize` 表示印记分页。
- 无效请求返回 `400/40001`。缺少有效身份返回 `401/40101`，权限不足返回 `403/40301`，账号禁用返回 `403/40302`。资源不存在或对调用者不可见返回 `404/40401`，状态冲突返回 `409/40901`，业务内容命中敏感词返回 `422/42201`。

## 圈子与话题

### 圈子查询与成员操作

| 请求示例 | 成功响应 |
| --- | --- |
| `GET /api/circles?keyword=摄影&joined=true&page=1` | 圈子摘要分页 |
| `GET /api/circles/7?page=1` | 圈子摘要和圈内印记分页 |
| `POST /api/circles` | 新建后的圈子摘要 |
| `PUT /api/circles/7` | 更新后的圈子摘要 |
| `POST /api/circles/7/members` | `{"circleId":"7","joined":true,"memberRole":"MEMBER"}` |
| `DELETE /api/circles/7/members/me` | `{"circleId":"7","joined":false,"memberRole":null}` |
| `PUT /api/circles/7/posts/42/pin`，请求体 `{"pinned":true}` | `{"circleId":"7","postId":"42","pinned":true}` |
| `DELETE /api/circles/7/posts/42` | `{"circleId":"7","postId":"42","removed":true}` |

圈子摘要示例。列表项和创建、编辑响应使用这些字段。详情增加下例中的印记分页字段。

```json
{
  "id": "7",
  "name": "校园摄影",
  "description": "记录校园四季",
  "category": "摄影",
  "coverUrl": null,
  "ownerId": "12",
  "ownerNickname": "小林",
  "status": "ACTIVE",
  "memberCount": 8,
  "joined": true,
  "memberRole": "OWNER",
  "canManage": true,
  "posts": [
    {"id":"42","title":"图书馆晚霞","content":"晚课后拍到的晚霞。","author":{"id":"18","nickname":"小雨"},"createdAt":"2026-11-24 18:30:00","pinned":true}
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

- 列表按创建时间和 ID 倒序，默认展示全部启用圈子。可选 `keyword` 去除首尾空白后按圈名包含匹配，最多 100 字。可选 `joined` 取 `true` 或 `false`，按当前用户的成员关系筛选。
- 创建和编辑使用同一请求体，例如 `{"name":"校园摄影","description":"记录校园四季","category":"摄影"}`。`name` 去除首尾空白后必填，最多 30 字，同名返回 `409/40901`。`description` 最多 300 字，`category` 最多 20 字，可为空字符串，省略时按空字符串处理。创建者自动成为 `OWNER`。圈子摘要的 `memberRole` 为 `OWNER`、`MANAGER`、`MEMBER` 或 `null`，`joined` 由此计算。本周用种子数据配置 `MANAGER` 成员，成员任命入口留到成员管理页面接入时实现。
- 加入和退出无请求体。重复加入返回当前成员角色，重复退出仍返回成功。圈主退出返回 `409/40901`。编辑、置顶和移除要求圈主或圈管理员权限。圈子暂停后从用户侧列表和详情隐藏，停止加入、发布关联和圈务操作，普通成员仍可退出。
- 圈内印记按访问者的关注、好友和作者身份过滤，排除未解锁胶囊和下架、已删除内容。印记详情的 Week 2 可见性由印记模块接入。按置顶、发布时间、ID 倒序。置顶和移除前要核对印记当前归属及调用者对印记的读取权限。移除清除圈子关联和置顶状态，印记仍可按原可见性在其他入口访问。
- 圈子模块通过 `CircleService.isActive`、`activeMemberRole` 和 `requireActiveMember` 提供启用状态、成员角色及发布事务内的成员检查，供发布、首页和同频推荐接入。发布或编辑时关联圈子要求作者为该启用圈子的成员。圈子暂停后，首页圈子流和同频度的圈子维度排除该圈；印记原有可见性照常生效。

### 公开话题聚合

话题 ID 沿用 `tag` 的 ID。`GET /api/topics?keyword=摄影&page=1` 返回话题摘要分页，按 `postCount` 倒序、ID 升序；`keyword` 可选，按话题名包含匹配，最多 100 字。摘要示例为 `{"id":"3","name":"摄影","description":"校园影像","postCount":1,"participantCount":1}`。

`GET /api/topics/3?page=1` 返回摘要及印记分页，例如

```json
{
  "id": "3",
  "name": "摄影",
  "description": "校园影像",
  "postCount": 1,
  "participantCount": 1,
  "posts": [
    {"id":"42","title":"图书馆晚霞","content":"晚课后拍到的晚霞。","author":{"id":"18","nickname":"小雨"},"createdAt":"2026-11-24 18:30:00"}
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

只展示启用话题，停用话题的详情返回 `404/40401`。聚合、印记数和去重作者数均基于公开、已发布且当前可读的印记，包括已到期可读的胶囊。印记按发布时间和 ID 倒序。话题未填写简介时 `description` 为 `null`。

## 举报与处理

| 请求示例 | 请求体 | 成功响应 |
| --- | --- | --- |
| `POST /api/reports` | `{"targetType":"COMMENT","targetId":"81","reason":"疑似广告"}` | `{"id":"26","status":"PENDING"}` |
| `GET /api/circles/7/reports?status=PENDING` | 无 | 圈内举报分页 |
| `PATCH /api/circles/7/reports/26` | `{"action":"REJECT","note":"未发现违规"}` | `{"id":"26","status":"REJECTED","handledAt":"2026-11-25 10:00:00"}` |
| `GET /api/admin/reports?status=PENDING&targetType=COMMENT` | 无 | 全站举报分页 |
| `PATCH /api/admin/reports/26` | `{"action":"DELETE_COMMENT","note":"已核实"}` | `{"id":"26","status":"RESOLVED","handledAt":"2026-11-25 10:00:00"}` |

提交时 `targetType` 为 `POST` 或 `COMMENT`。`reason` 去除首尾空白后必填，最多 200 字，写入举报说明，普通提交的分类记为 `OTHER`。举报人取 JWT 身份，圈子 ID 由目标印记或评论所属印记推导。评论必须仍可阅读，且其所属印记对举报人可见。同一用户对同一目标已有待处理举报时返回 `409/40901`。

查询可按 `status=PENDING|RESOLVED|REJECTED`、`targetType=POST|COMMENT` 筛选，省略时不限，按提交时间和 ID 倒序。列表项示例。

```json
{
  "id":"26","reporterId":"12","reporterNickname":"小林",
  "targetType":"COMMENT","targetId":"81","circleId":"7",
  "targetTitle":"图书馆晚霞","targetContent":"被举报的评论","imageUrls":[],
  "reason":"疑似广告","status":"PENDING",
  "handlerId":null,"note":null,"handledAt":null,"createdAt":"2026-11-25 09:30:00"
}
```

`targetTitle` 对评论为所属印记标题，`targetContent` 为被举报原文。评论举报另返回 `imageUrls`；纯图片评论的 `targetContent` 为空字符串，图片在 `imageUrls` 中。印记举报的 `imageUrls` 为 `[]`。无图评论的 `imageUrls` 为 `[]`。本地图片返回带访问票据的地址。全站后台票据允许管理员预览已下架或非公开印记下的评论图；圈内列表按调用者当前可读范围签发。无圈子时 `circleId` 为 `null`，原文不可取得时相应字段返回 `null`。后台可查看全站举报和可取得的原文。圈内列表只返回举报时和当前均归属本圈、调用者可读的目标，省略 `reporterId` 和 `reporterNickname`。圈内审核再次检查同样的范围，越界举报返回 `404/40401`。

| `action` | 全站后台 | 圈主或圈管理员 | 结果 |
| --- | --- | --- | --- |
| `REJECT` | 印记、评论 | 圈内印记、评论 | `REJECTED` |
| `OFFLINE` | 印记 | 无 | 下架印记，`RESOLVED` |
| `REMOVE_POST` | 无 | 圈内印记 | 移出本圈，`RESOLVED` |
| `DELETE_COMMENT` | 评论 | 无 | 软删除评论，`RESOLVED` |

`note` 最长 300 字，可以省略。动作与目标类型不匹配时返回 `400/40001`，操作超出角色权限时返回 `403/40301`。需要删除评论的圈内举报留在 `PENDING`，由全站管理员处理。

每次只处理当前这条举报。同一印记或评论的其他举报维持原状态。全站管理员可以对已经下架的印记或已经删除的目标继续处理其他待处理举报，并按相应动作记录结果。同一条举报重复处理时返回 `409/40901`。

内容处置、举报状态和站内通知在同一个事务中写入。全站后台处理时也在该事务写审计日志。给仍启用的举报人发送 `REPORT_RESOLVED` 通知，分类为 `SYSTEM`，关联类型为 `REPORT`，关联 ID 为当前举报 ID，`actorId` 留空。通知正文显示处理结果，未读数在事务提交后推送。

## 管理后台

### 用户、印记和评论

| 请求示例 | 请求体 | 成功响应 |
| --- | --- | --- |
| `GET /api/admin/users?keyword=小林&status=ACTIVE` | 无 | [用户列表](../api.md#后台用户查询)原有结构 |
| `PATCH /api/admin/users/12/status` | `{"status":"DISABLED"}` | `{"id":"12","status":"DISABLED"}` |
| `GET /api/admin/posts?visibility=CONNECTIONS&status=OFFLINE&circleId=7` | 无 | [后台印记列表](../api.md#后台印记列表)原有结构，可见性增加 `CONNECTIONS` |
| `PATCH /api/admin/posts/42/status` | `{"status":"PUBLISHED"}` | `{"id":"42","status":"PUBLISHED"}` |
| `DELETE /api/admin/posts/42` | 无 | `{"id":"42","status":"DELETED"}` |
| `GET /api/admin/comments?keyword=晚霞&postId=42&page=1` | 无 | 评论分页 |
| `DELETE /api/admin/comments/81` | 无 | `{"id":"81","status":"DELETED"}` |

- 后台可以把普通账号设为 `ACTIVE` 或 `DISABLED`。禁用期间，登录和使用已签发 JWT 的请求均返回 `403/40302`。恢复启用后，仍在有效期内且凭据版本一致的 JWT 可以继续使用。
- 印记列表除现有 `visibility`、`status` 外，可按 `keyword`（标题或正文）、`authorId`、`circleId`、`mediaType`（`TEXT`、`IMAGE`、`VIDEO`）及 `createdFrom`、`createdTo`（发布日期，含两端）筛选。各条件组合使用，空字符串等同于省略，反向日期区间返回 `400/40001`。媒体分类规则与大屏相同，此处按筛选后的印记分类。印记详情沿用现有路径与字段结构，扩展支持 `CONNECTIONS`。后台详情里的本地图片通过 `imageUrl` 返回 data URL，管理员可以在详情页预览。
- 印记状态接口接受 `OFFLINE` 和 `PUBLISHED`。删除标记为 `DELETED`，已删除印记请求详情或变更上架状态返回 `404/40401`。下架和删除后，用户侧首页、搜索、详情、评论和媒体读取都按统一可见性规则处理；恢复上架后仍检查原可见性及胶囊开启时间。
- 评论按 `keyword`（评论正文、作者昵称、印记标题）、`postId` 和 `authorId` 筛选，可查看已下架印记下的评论，排除已删除评论和已删除印记。父评论软删除时保留子回复，用户侧沿用评论模块的展示规则。列表项包含 `imageUrls`。纯图片评论的 `content` 为空字符串。本地图片返回带访问票据的地址，管理员可以预览已下架或非公开印记下的评论图。无图时 `imageUrls` 为 `[]`。
- 关键词去除首尾空白，最多 100 字。印记、评论列表按发布时间和 ID 倒序。用户和印记重复设置为当前状态、对已有软删除记录重复执行删除，均返回当前状态，只在状态改变时写审计日志。

评论列表项示例。

```json
{"id":"81","postId":"42","postTitle":"图书馆晚霞","parentId":null,"content":"被举报的评论","author":{"id":"18","nickname":"小雨"},"createdAt":"2026-11-24 19:00:00","imageUrls":[]}
```

### 圈子和话题治理

| 请求示例 | 请求体 | 成功响应 |
| --- | --- | --- |
| `GET /api/admin/circles?keyword=摄影&status=DISABLED` | 无 | 圈子分页，列表项示例 `{"id":"7","name":"校园摄影","description":"记录校园四季","category":"摄影","status":"DISABLED","ownerNickname":"小林","memberCount":8}` |
| `PATCH /api/admin/circles/7/status` | `{"status":"ACTIVE"}` | `{"id":"7","status":"ACTIVE"}` |
| `GET /api/admin/topics?status=ACTIVE` | 无 | 话题分页，列表项为[话题摘要](#公开话题聚合)加 `status` |
| `POST /api/admin/topics` | `{"name":"摄影","description":"校园影像"}` | 创建后的话题摘要和状态，初始为 `ACTIVE` |
| `PUT /api/admin/topics/3` | `{"name":"校园摄影","description":"校园影像"}` | 更新后的话题摘要和状态 |
| `PATCH /api/admin/topics/3/status` | `{"status":"DISABLED"}` | `{"id":"3","status":"DISABLED"}` |

两个列表均支持 `keyword`（名称，最多 100 字）和 `status=ACTIVE|DISABLED`，省略状态时查全部，按创建时间和 ID 倒序。话题名必填，去除首尾空白后最多 30 字，重名返回 `409/40901`。简介最多 255 字，可省略或传空字符串清空。停用话题后保留原有标签关联，从话题聚合和标签选项中隐藏，发布或编辑时拒绝新关联。圈子暂停后保留圈资料、成员和印记关联。恢复后按当前权限重新展示。PR #15 已有圈子状态操作和话题列表，话题写操作供后续管理页接入。

### 敏感词和审计日志

| 请求示例 | 请求体 | 成功响应 |
| --- | --- | --- |
| `GET /api/admin/sensitive-words?page=1` | 无 | 启用词条分页，列表项示例 `{"id":"9","word":"示例词","createdAt":"2026-11-25 09:30:00"}` |
| `POST /api/admin/sensitive-words` | `{"word":"示例词"}` | 新增后的词条，结构同列表项 |
| `DELETE /api/admin/sensitive-words/9` | 无 | `{"id":"9","status":"DISABLED"}` |
| `GET /api/admin/audit-logs?action=POST_STATUS&adminId=2&page=1&pageSize=30` | 无 | 审计日志分页 |

`word` 去除首尾空白后必填，最多 50 字。启用词条重复提交返回 `409/40901`，重新添加已停用词条时恢复原 ID。删除停用词条，重复停用同一 ID 仍成功。词库以数据库为准，增删提交后刷新缓存，下一次内容校验和助手预检使用新词库。敏感词校验命中时，业务写入仍按 `422/42201` 处理。

日志支持按 `action`、`adminId` 和 `targetType` 查找，两个列表均按创建时间和 ID 倒序。后台每次成功改变业务状态时，在同一事务写入一条审计日志。动作值为 `USER_STATUS`、`POST_STATUS`、`POST_DELETE`、`COMMENT_DELETE`、`CIRCLE_STATUS`、`TOPIC_CREATE`、`TOPIC_UPDATE`、`TOPIC_STATUS`、`REPORT_RESOLVE`、`SENSITIVE_WORD_CREATE` 或 `SENSITIVE_WORD_DELETE`。`targetType` 对应 `USER`、`POST`、`COMMENT`、`CIRCLE`、`TOPIC`、`REPORT` 或 `SENSITIVE_WORD`。记录身份、目标及简短操作结果，避免把举报原文、账号凭据写入日志。

```json
{"id":"53","adminId":"2","adminNickname":"值班管理员","action":"POST_STATUS","targetType":"POST","targetId":"42","description":"PUBLISHED → OFFLINE","createdAt":"2026-11-25 10:00:00"}
```

### 数据大屏

`GET /api/admin/dashboard` 无请求参数。PR #15 同时调用 `GET /api/admin/statistics`，大屏的 `userCount` 和 `postCount` 沿用[基础统计](../api.md#后台基础统计)口径。Week 2 的 `postCount` 覆盖三种可见性。

```json
{
  "userCount": 12,
  "activeToday": 2,
  "postCount": 18,
  "pendingReportCount": 1,
  "trend": [
    {"date":"2026-11-19","posts":0,"interactions":0},
    {"date":"2026-11-20","posts":0,"interactions":0},
    {"date":"2026-11-21","posts":1,"interactions":2},
    {"date":"2026-11-22","posts":0,"interactions":0},
    {"date":"2026-11-23","posts":2,"interactions":4},
    {"date":"2026-11-24","posts":1,"interactions":3},
    {"date":"2026-11-25","posts":1,"interactions":1}
  ],
  "mediaDistribution": [{"name":"纯文字","value":2},{"name":"图文","value":8},{"name":"视频","value":3}],
  "popularTopics": [{"name":"摄影","value":4}],
  "activeCircles": [{"name":"校园摄影","value":5}],
  "moodDistribution": [{"name":"开心","value":6}],
  "reportStats": [{"name":"待处理","value":1},{"name":"已处理","value":3},{"name":"已驳回","value":0}]
}
```

| 字段 | 统计口径 |
| --- | --- |
| `activeToday` | 按北京时间统计今日有发布、评论或贴纸回响记录的普通账号去重数，使用下述有效内容口径。 |
| `pendingReportCount`、`reportStats` | 全站举报当前状态总数。三个状态桶固定，缺少时填 0。 |
| `trend` | 按北京时间统计含今天的最近 7 个自然日，从早到晚补齐缺失日期。发布数按印记创建时间，互动数为评论与四种贴纸回响的创建记录之和，排除收藏。 |
| `mediaDistribution` | 有效印记按媒体分桶。有视频时归视频，否则有图片归图文，其余归纯文字。V1 的单图记录也计为图文。每条只计一次，空桶填 0。 |
| `popularTopics` | 近 7 日发布的有效印记按启用标签计数，取前 10。一条印记可计入多个标签。 |
| `activeCircles` | 近 7 日圈内印记收到的有效评论和贴纸回响之和，只取启用圈子前 10。 |
| `moodDistribution` | 有效印记按心情值计数，空心情不计。 |

图表的有效内容为当前已发布、已到开启时间的印记及未删除评论和现存回响，覆盖后台可管理的全部可见性。榜单仅返回正计数，计数相同时按 ID 升序。无数据时榜单和心情分布返回 `[]`，指标为 `0`，趋势仍返回 7 天。榜单、分布和举报各项的 `value` 均为整数计数。

## 拾光助手

运行后端时用 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL` 配置自己的 OpenAI 兼容模型。配置对当前后端实例生效。

模型未配置、调用超时或返回无效结果时，接口返回 `503/50301`。润色提示「润色暂不可用」，小程序保留原草稿。对话提示「拾光助手暂不可用」。查询尚未接入或暂时不可用时，对话同样返回 `503/50301`，提示具体功能，例如「同频推荐暂不可用」。查到零条记录时照常返回成功和空列表。为兼容现有小程序，成功响应的 `fallbackMode` 固定为 `false`。

### 润色草稿

`POST /api/agent/polish`。请求中的 `title`、`content` 去除首尾空白后至少一项非空，分别最多 100 和 2,000 字。`mood`、`campusLocation`、`tagIds` 可省略，标签最多 5 个。心情、地点和标签使用发布时的配置值。

```json
{"title":"图书馆","content":"下了晚课，图书馆那边有很好看的晚霞。","mood":"","campusLocation":"","tagIds":["3"]}
```

```json
{
  "polishedTitle":"图书馆晚霞",
  "polishedContent":"下晚课后，我在图书馆附近看到了晚霞。",
  "recommendedTags":[{"id":"3","name":"摄影"}],
  "recommendedMood":"",
  "recommendedCircle":{"id":"7","name":"校园摄影"},
  "moderationHint":"",
  "summary":"保留晚课和晚霞两个细节，调整了句序。",
  "fallbackMode":false
}
```

标签和圈子建议来自当前可用的标签与调用者有权关联的圈子。无建议时 `recommendedTags` 为 `[]`、`recommendedMood` 为 `""`、`recommendedCircle` 为 `null`。敏感词预检提示放在 `moderationHint`，无提示返回空字符串。用户点「采用」后回填表单，发布仍走普通印记接口及其内容校验。

### 对话、检索与故事集草稿

`POST /api/agent/chat`。必填 `message` 去除首尾空白后限 1 至 500 字。可选 `history` 按时间正序排列，最多 6 条，每条包含 `role`（`user` 或 `assistant`）和 1 至 1,000 字的 `content`。

```json
{"message":"把我拍的图书馆晚霞整理成一个故事集","history":[{"role":"user","content":"我想回顾一下校园摄影"}]}
```

```json
{
  "reply":"找到一条图书馆晚霞的记录，已整理成草稿。",
  "intent":"STORY_DRAFT",
  "posts":[{"id":"42","title":"图书馆晚霞","excerpt":"晚课后拍到的晚霞。","mood":"","campusLocation":"","eventDate":null,"createdAt":"2026-11-24 18:30:00"}],
  "similarUsers":[],
  "storyDraft":{"title":"图书馆晚霞","description":"晚课后的校园影像","visibility":"PRIVATE","postIds":["42"],"posts":[{"id":"42","title":"图书馆晚霞"}]},
  "fallbackMode":false
}
```

- `intent` 取 `SEARCH`、`SIMILAR_USERS`、`STORY_DRAFT` 或 `GENERAL`。无匹配时 `posts`、`similarUsers` 返回 `[]`，无草稿时 `storyDraft` 为 `null`。同频卡示例为 `{"userId":"18","nickname":"小雨","similarityPercent":76,"commonPoints":["摄影"],"reason":"都关注校园摄影","followed":false}`。
- 模型提取用户要查的内容和筛选条件，后端用当前登录用户的身份查询。搜索范围包括本人的印记、公开印记和按关系可见的印记。用户明确找自己的记录时，按本人筛选。搜索和草稿候选均检查印记状态、可见性和胶囊开启时间。同频推荐使用公开数据。
- 故事集草稿只选当前用户发布的印记，与小程序从个人时光轴选素材的方式一致。`postIds` 与 `posts` 顺序相同。用户确认后，小程序调用 `POST /api/stories`，提交 `{title,description,visibility,postIds}`。故事集接口校验收录权限后保存。用户确认关注时，小程序调用 `POST /api/users/{userId}/follow`。

### 待联调的接口

| 依赖 | 联调时检查什么 |
| --- | --- |
| `GET /api/posts/search` 的 Week 2 查询 | 按日期、心情、地点、作者等条件检索，并验证关系可见性及本人草稿候选。 |
| `GET /api/social/similar-users` 对应的查询 | 返回真实的同频用户、同频度和共同点。 |
| `POST /api/stories` | 在小程序确认草稿后保存，并验证印记收录权限。若候选查询已接入，可以先验收草稿预览。 |

助手用测试数据验证对话流程。接入真实查询时，分别注册实现 `AgentSearch` 和 `AgentRecommendation` 的 Spring Bean。故事集保存继续走小程序现有的确认流程。
