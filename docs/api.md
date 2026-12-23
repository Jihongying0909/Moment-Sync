# API 文档

## Week 2 印记与个人记忆（本分支已实现）

完整请求、响应、权限、错误码及数据库升级见 [廖子豪：多媒体印记与个人记忆](modules/week2-post-memory-lzh.md)。视频上传、编辑/删除、带票据媒体读取、时间线、故事集、胶囊和年报以该文档为准；下方第一周单图示例继续兼容。此分支包含尚未合入 develop 的 #17 / #18 和江可妮前端分支依赖，合并顺序和验证结果见 [交付说明](modules/week2-lzh-delivery.md)。

## 统一约定

JSON 请求体须为单个完整文档；拼接多个 JSON 文档或附加非空白内容返回 `400/40001`，请求不写入业务数据。

- 所有接口位于 `/api` 下，响应格式为 `application/json`。请求体格式以各接口的约定为准。
- 需要登录的接口使用 `Authorization: Bearer <token>`。
- 时间格式为 `yyyy-MM-dd HH:mm:ss`。

### 响应结构

业务接口统一使用 `ApiResponse<T>`。成功时 `code` 为 `0`，`message` 为 `success`，`data` 放接口数据。失败时返回对应的 HTTP 状态和业务错误码，`data` 为 `null`。前端按状态码和业务错误码判断处理方式，`message` 用于提示。

```json
{
  "code": 0,
  "message": "success",
  "data": {}
}
```

响应示例：

```json
{
  "code": 40101,
  "message": "请先登录",
  "data": null
}
```

### 错误码与后端处理

| HTTP 状态 | 业务错误码 | 含义 |
| --- | --- | --- |
| `400` | `40001` | 请求参数不合法或请求体格式错误 |
| `401` | `40101` | 缺少有效的登录身份 |
| `403` | `40301` | 已登录，角色权限不足 |
| `403` | `40302` | 当前账号已被禁用 |
| `403` | `40303` | 时光胶囊尚未到达开启时间 |
| `404` | `40401` | 目标资源不存在或当前用户不可见 |
| `409` | `40901` | 状态冲突或重复提交（如重复申请好友、重复报名） |
| `413` | `41301` | 上传图片或请求超过大小限制 |
| `415` | `41501` | 请求的 `Content-Type` 不受支持 |
| `422` | `42201` | 内容命中敏感词 |
| `500` | `50001` | 未预期的服务异常 |
| `503` | `50301` | 服务所需的数据库、模型或业务查询暂不可用 |

新增接口复用 `ApiResponse` 和已定义的错误码，业务校验失败用 `ApiException` 表达。需要新增业务错误码时，在对应接口条目里记录 HTTP 状态、错误码和含义。未预期的异常保留服务端日志，响应只给通用提示。

`ApiExceptionHandler` 统一处理业务接口和上传异常；鉴权过滤器单独处理 `401`、`403`。

## 接口清单

| 功能 | 方法 | 路径 | 权限 | 状态 |
| --- | --- | --- | --- | --- |
| 健康检查 | GET | `/api/health` | 公开 | 可联调 |
| 普通用户登录 | POST | `/api/auth/login` | 公开 | 可联调 |
| 当前用户信息 | GET | `/api/users/me` | 需登录 | 可联调 |
| 管理员登录 | POST | `/api/admin/auth/login` | 公开，登录时校验管理员角色 | 可联调 |
| 标签配置 | GET | `/api/tags` | 需登录 | 可联调 |
| 心情配置 | GET | `/api/moods` | 需登录 | 可联调 |
| 地点配置 | GET | `/api/locations` | 需登录 | 可联调 |
| 单张图片上传 | POST | `/api/files/images` | 需登录 | 可联调 |
| 发布印记 | POST | `/api/posts` | 需登录 | 可联调（团队环境待验收） |
| 首页印记列表 | GET | `/api/posts` | 需登录 | 可联调（团队环境待验收） |
| 印记详情 | GET | `/api/posts/{id}` | 需登录 | 可联调（团队环境待验收） |
| 搜索印记 | GET | `/api/posts/search` | 需登录 | 可联调 |
| 发表评论 | POST | `/api/posts/{id}/comments` | 需登录 | 可联调 |
| 评论列表 | GET | `/api/posts/{id}/comments` | 需登录 | 可联调 |
| 后台用户查询 | GET | `/api/admin/users` | 管理员 | 可联调 |
| 后台内容列表 | GET | `/api/admin/posts` | 管理员 | 可联调 |
| 后台内容详情 | GET | `/api/admin/posts/{id}` | 管理员 | 可联调 |
| 内容下架 | PATCH | `/api/admin/posts/{id}/status` | 管理员 | 可联调 |
| 后台基础统计 | GET | `/api/admin/statistics` | 管理员 | 可联调 |

## 拾光助手

拾光助手的当季寻景和明信片寄语服务于小程序。前端已按这些字段调用，后端按契约为准。当前状态为可联调。

两个接口都返回 `source`，值为 `LLM` 或 `FALLBACK`。模型未配置、超时或返回异常时，接口仍返回 HTTP 200 和本地结果；参数、身份和资源错误使用统一错误码。

POST 请求使用 `Content-Type: application/json`，请求体为单个 JSON 文档。

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 当季寻景推荐 | POST | `/api/agent/scenery/season-recommend` | 需登录 |
| 明信片寄语 | POST | `/api/agent/scenery/blessing` | 需登录 |

### 当季寻景推荐

`POST /api/agent/scenery/season-recommend`，需登录。

请求字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `campus` | 字符串 | 是 | `YUEHAI` 或 `LIHU` |
| `month` | 整数 | 是 | `1` 到 `12` |
| `question` | 字符串 | 否 | 用户的原问题，最多 500 字 |

```json
{
  "campus": "YUEHAI",
  "month": 12,
  "question": "这个月深大哪里最出片？"
}
```

成功响应：

```json
{
  "reply": "12 月的杜鹃山落羽杉正红，傍晚侧逆光最出片。",
  "spotIds": ["3", "10"],
  "spots": [
    {
      "id": "3",
      "code": "SZU-YH-03",
      "name": "杜鹃山落羽杉",
      "campus": "YUEHAI",
      "locationHint": "杜鹃山坡与湖畔",
      "category": "FLORA",
      "bloomMonths": [12, 1, 2],
      "stampLabel": "杉红",
      "mapX": 55.0,
      "mapY": 64.0,
      "coverUrl": "/uploads/scenery/szu-yh-03.webp",
      "description": "十二月冬季限定焦糖红杉，倒映在湖畔构成深大独有的冬日油画。",
      "photoTip": "12 月傍晚 16:30 侧逆光拍摄，红杉色彩最饱和通透。"
    }
  ],
  "source": "LLM"
}
```

| 字段 | 说明 |
| --- | --- |
| `reply` | 给用户看的一段推荐语 |
| `spotIds` | 推荐点位 ID，顺序与 `spots` 一致 |
| `spots` | 推荐点位，1 到 3 个 |
| `source` | `LLM` 或 `FALLBACK` |

`spots` 里的点位字段与风物列表保持一致，至少包含 `id`、`name`、`campus`、`photoTip`。前端卡片使用 `id`、`name`、`campus` 和 `photoTip`，其余字段用于后续跳转和展示。

推荐规则：

- 先按校区和月份选当季点位，不足 3 个时用同校区全年点位补足，不跨校区。
- 没有可用点位时，`spots` 和 `spotIds` 返回 `[]`，`reply` 说明本月该校区暂无当季风物。
- 模型返回不存在的点位、重复 ID 或空推荐语时，整体改用本地结果。

错误码：

| HTTP 状态 / 业务码 | 场景 |
| --- | --- |
| `400 / 40001` | `campus` 不是 `YUEHAI` 或 `LIHU`，`month` 不在 1 到 12，或 `question` 超长 |
| `401 / 40101` | 缺少有效登录身份 |
| `503 / 50301` | 数据库等基础服务暂不可用。模型不可用不属于此类，仍返回 200 和 `FALLBACK` |

### 明信片寄语

`POST /api/agent/scenery/blessing`，需登录。

请求字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `spotId` | 字符串 | 是 | 风物点位 ID |
| `draftText` | 字符串 | 否 | 用户已写的草稿，最多 120 字 |

```json
{
  "spotId": "3",
  "draftText": "今天拍了红杉很好看"
}
```

成功响应：

```json
{
  "suggestions": [
    "十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。",
    "把这一抹焦糖色的暖阳，夹进你的岁末手账。",
    "落羽杉倒映在水里，像一封写给十二月的慢信。"
  ],
  "source": "FALLBACK"
}
```

| 字段 | 说明 |
| --- | --- |
| `suggestions` | 3 条寄语，每条最多 120 字 |
| `source` | `LLM` 或 `FALLBACK` |

生成规则：

- 模型返回 3 条有效寄语时，`source` 为 `LLM`。
- 模型返回不足 3 条时，用该点位自带寄语补齐。只要混入本地内容，`source` 为 `FALLBACK`。
- 模型未配置、超时或返回非法内容时，直接返回该点位的 3 条本地寄语。

错误码：

| HTTP 状态 / 业务码 | 场景 |
| --- | --- |
| `400 / 40001` | `spotId` 不是有效 ID，或 `draftText` 超过 120 字 |
| `401 / 40101` | 缺少有效登录身份 |
| `404 / 40401` | 风物点位不存在 |
| `503 / 50301` | 数据库等基础服务暂不可用。模型不可用仍返回 200 和 `FALLBACK` |

## 账号与登录接口

### 普通用户登录与管理员登录

| 方法 | 路径 | 权限 |
| --- | --- | --- |
| POST | `/api/auth/login` | 无需登录 |
| POST | `/api/admin/auth/login` | 无需登录，账号需具备管理员角色 |

请求使用 `Content-Type: application/json`。`username` 和 `password` 都是必填的 JSON 字符串。`username` 去除首尾空白后最多 50 个字符。`password` 按原样校验，UTF-8 编码最长 72 字节。

```json
{"username":"student_a","password":"<本地演示密码>"}
```

两个入口共用 BCrypt 密码校验和 JWT 签发，成功响应结构相同。登录按账号密码校验，请求携带的旧令牌不参与登录。管理员登录时使用管理员账号，响应中的 `role` 为 `ADMIN`。

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "token": "<JWT>",
    "user": {
      "id": "2",
      "username": "student_a",
      "nickname": "小光",
      "avatarUrl": null,
      "role": "USER"
    }
  }
}
```

JWT 包含当前数据库 `credential_version`。密码修改后旧 JWT 立即失效；历史无版本声明的 JWT 仅在账号版本仍为 0 时有效。每次认证重新校验账号状态与角色，禁用立即生效。

`token` 有效期为 2 小时，前端保存原始令牌，在后续请求中使用 `Authorization: Bearer <token>`。`user.id` 为字符串，`avatarUrl` 未配置时为 `null`，`role` 为 `USER` 或 `ADMIN`。

### 当前用户信息

`GET /api/users/me` 需要 Bearer JWT，无请求体和查询参数。`data` 直接返回用户信息，不包装在 `user` 字段下。保留 `id/username/nickname/avatarUrl/role`，新增 `bio`（可为 null）和 `interests`（`[{"id":"1","name":"学习"}]`，按 ID 升序，仅启用标签）。

```http
GET /api/users/me
Authorization: Bearer <JWT>
```

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "2",
    "username": "student_a",
    "nickname": "小光",
    "avatarUrl": null,
    "role": "USER"
  }
}
```

### 账号接口常见错误

| 接口 | HTTP 状态 / 业务码 | 场景 |
| --- | --- | --- |
| 两个登录接口 | `400 / 40001` | JSON 格式错误、账号或密码缺失、字段类型错误、长度超限 |
| 两个登录接口 | `401 / 40101` | 账号或密码不正确，或账号不存在/不可使用（禁用见 40302） |
| 管理员登录 | `403 / 40301` | 账号密码正确，但账号没有管理员权限 |
| 两个登录接口 | `415 / 41501` | 请求使用不支持的 `Content-Type`，例如 `text/plain` |
| 当前用户信息 | `401 / 40101` | 令牌缺失、无效、过期或密码已修改 |
| 登录 / 需登录接口 | `403 / 40302` | 密码正确但账号被禁用，或有效 JWT 所属账号被禁用 |
| 所有账号接口 | `500 / 50001` | 服务暂时不可用 |

## 已实现接口

- 健康检查连库成功时返回 HTTP `200` 和 `data.database: UP`，连库失败时返回 HTTP `503` 和错误码 `50301`。
- 搜索、评论列表和发表评论已接入后端，集成测试覆盖真实 JWT，待团队环境和小程序联调。请求参数、返回字段和错误码见 [搜索评论接口契约](modules/search-comment-cax.md#api-契约)。

## 待开发接口的联调约定

- 标签、心情和地点的取值、图片上传的返回字段及发布请求的图片引用方式待联调确认。发布时检查标题和正文的敏感词。
- 普通用户在首页、详情和搜索只能看到公开且已发布的印记。下架后，这些入口不再展示该印记，普通用户也无法读取或发布其评论。

## 配置接口

`GET /api/tags`、`GET /api/moods`、`GET /api/locations` 均要求真实 JWT 和 ACTIVE 账号。

- 标签：`data` 为 `[{"id":"2","name":"摄影"}]`；读取数据库 `tag` 中 ACTIVE 记录，按 ID 升序，ID 保持字符串；没有标签时返回 `[]`。
- 心情：`data` 为名称数组，默认 `["开心","平静","期待","充实","疲惫","难过"]`。
- 地点：`data` 为名称数组，默认 `["图书馆","运动场","活动中心","教学楼","食堂","宿舍"]`。
- 心情和地点分别通过 `CAMPUS_MOODS`、`CAMPUS_LOCATIONS` 逗号分隔配置；启动时去首尾空白、去重，拒绝空配置和超过数据库长度的名称。变更需重启。
- 发布请求提交 `tagIds` 字符串数组、`mood` 名称和 `campusLocation` 名称，发布负责人需在服务端验证它们。

## 图片上传

2026-11-25 记录本次确认的联调约定，字段与江可妮的印记前端、现有搜索响应对齐。当前已实现图片上传、发布、首页与详情。上传已落实文件字段、返回地址和大小限制，印记后端需同步字段校验、敏感词校验及可见性规则。

四个接口都需要 `Authorization: Bearer <token>`。成功统一返回 HTTP `200` 和 `{code: 0, message: "success", data: ...}`。印记、作者、标签的 ID 在响应中均为字符串，客户端不能先转换成 JavaScript Number。

### 单张图片上传

`POST /api/files/images`

- 请求为 `multipart/form-data`，文件字段名固定为 `file`，每次上传一张图片；缺少、重复或额外文件字段返回 `40001`。
- 仅支持实际可解码的 JPEG、PNG，最多 2000 万像素。不信任扩展名或客户端 MIME；重新编码移除原始元数据和尾随内容，以 UUID 文件名保存。GIF、WebP、HEIC、SVG 请先转换格式。
- 文件保存到 `UPLOAD_DIR`（默认进程工作目录下 `./uploads`），URL 前缀使用 `UPLOAD_PUBLIC_BASE_URL`（默认 `http://localhost:8080`）。该配置是后端公共地址，不包含末尾 `/api`；真机必须使用可访问的服务地址。
- 图片通过 `GET /api/files/images/{生成的文件名}` 匿名访问，返回图片二进制及对应 MIME；微信 image 组件无需附加 Token。未找到图片返回 `40401`。上传接口仍要求登录。
- 第一周图片链接为公开、不可猜测的 UUID 地址；下架印记不会删除原图或撤销已知图片链接，后续私密媒体需单独设计访问控制。尚未关联印记的上传文件不会自动清理。
- 单张图片最大 `10MB`（`10 × 1024 × 1024` 字节），前后端均校验。后端须配置 multipart 文件上限，并为总请求大小预留表单开销。
- 标准成功响应固定使用 `data.imageUrl`。现有前端可以继续兼容 `data.url`，但它不是另一套标准响应。
- `imageUrl` 是小程序可直接访问的远端图片地址，不返回服务器文件系统路径或小程序本地临时路径。该地址随后作为发布请求的 `imageUrl`。

```json
{
  "code": 0,
  "message": "success",
  "data": {"imageUrl": "https://example.test/uploads/campus.jpg"}
}
```

上传客户端使用 `wx.uploadFile` 的 `name: "file"`；由上传 API 生成 multipart boundary，不手动设置 `Content-Type: application/json`。上传 Controller 已纳入公共异常处理，失败响应中的 `message` 可直接用于页面提示。


## 印记发布、首页与详情

负责人为廖子豪，对接江可妮的印记页面，和陈昂雄核对配置取值及上传图片引用。以下字段按当前 `miniprogram/modules/post/` 调用约定实现，团队环境联调后确认验收。

三个接口均需有效的 Bearer JWT。成功返回 HTTP `200`，响应使用统一的 `ApiResponse<T>`。

### 发布印记

`POST /api/posts` 使用 `Content-Type: application/json`。

| 字段 | JSON 类型 | 必填 | 约定 |
| --- | --- | --- | --- |
| `title` | 字符串 | 是 | 去除首尾空白后 1–100 个字符，全空白内容无效 |
| `content` | 字符串 | 是 | 去除首尾空白后 1–2000 个字符，全空白内容无效 |
| `imageUrl` | 字符串 | 否 | 上传结果中的图片引用，最多 500 个字符。支持 HTTP(S) URL 或以单个 `/` 开头的站内路径。省略、`null` 或空字符串表示无图 |
| `mood` | 字符串 | 否 | 配置选项的展示值，最多 30 个字符。省略、`null` 或空字符串表示未选择 |
| `campusLocation` | 字符串 | 否 | 配置选项的展示值，最多 100 个字符。省略、`null` 或空字符串表示未选择 |
| `tagIds` | 字符串数组 | 否 | 最多 5 项，每项为正整数 ID 字符串，范围不超过有符号 BIGINT。标签必须存在且为 `ACTIVE`，重复 ID 去重。省略、`null` 或 `[]` 表示无标签 |

文字长度按 Java / JavaScript 的 UTF-16 长度计算，与现有页面一致。心情和地点当前按字符串及长度校验，配置接口提供的候选取值需与陈昂雄联调确认。

```json
{
  "title": "校园晚霞",
  "content": "运动场旁边的晚霞很漂亮。",
  "imageUrl": "https://example.test/uploads/sunset.jpg",
  "mood": "开心",
  "campusLocation": "运动场",
  "tagIds": ["2", "5"]
}
```

作者由后端当前登录身份确定，发布状态为 `PUBLISHED`，可见性为 `PUBLIC`。标题和正文分别通过公共 `ContentPolicy` 检查后，印记、单张图片关联和标签关联在同一事务内保存，任一步失败均回滚。

成功时 `data` 返回完整印记对象，结构见下方示例，必须包含字符串 `id`。新印记的 `commentCount` 为 `0`。前端上传使用 `multipart/form-data` 的 `file` 字段，读取上传返回的 `url` 或 `imageUrl` 后，将引用以 `imageUrl` 字段提交到本接口。上传接口由陈昂雄维护。

### 首页列表

`GET /api/posts?page=1&pageSize=20` 无请求体。`page` 默认 `1`，范围 `1–100000`，`pageSize` 默认 `20`，范围 `1–50`。按 `created_at DESC, id DESC` 排序。

只返回 `PUBLIC + PUBLISHED` 的印记。`data` 为 `{ items, total, page, pageSize }`，其中 `items` 的每项使用下方印记结构，`total` 为公开且已发布的总条数。没有结果或页码超过末页时，`items` 为 `[]`，保留真实 `total`。

```json
{
  "code": 0,
  "message": "success",
  "data": { "items": [], "total": 0, "page": 1, "pageSize": 20 }
}
```

### 详情与公共印记结构

`GET /api/posts/{id}` 无请求体，`id` 为有符号 BIGINT 范围内的正整数。首页、详情和搜索共用可见性规则。找不到印记、已下架、已删除或非公开时，均返回 HTTP `404`、业务码 `40401`。

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "4",
    "title": "校园晚霞",
    "content": "运动场旁边的晚霞很漂亮。",
    "author": { "id": "2", "nickname": "小光", "avatarUrl": null },
    "imageUrl": "https://example.test/uploads/sunset.jpg",
    "mood": "开心",
    "campusLocation": "运动场",
    "tags": [{ "id": "2", "name": "摄影" }, { "id": "5", "name": "校园生活" }],
    "commentCount": 0,
    "createdAt": "2026-11-25 15:00:00"
  }
}
```

印记、作者、标签 ID 一律为字符串。`imageUrl`、`mood`、`campusLocation` 未设置时为 `null`，`tags` 没有有效标签时为 `[]`。标签只展示 `ACTIVE` 项并按 ID 升序排列。`commentCount` 只统计 `PUBLISHED` 评论。`createdAt` 使用数据库时间，格式为 `yyyy-MM-dd HH:mm:ss`。

### 印记接口常见错误

| HTTP 状态 | 业务码 | 场景 |
| --- | --- | --- |
| `400` | `40001` | JSON 格式或字段类型错误，标题/正文缺失或超限，可选字段超限，图片引用无效，标签无效或已停用，分页或路径 ID 无效 |
| `401` | `40101` | 缺少有效登录身份、Token 失效或密码已修改 |
| `404` | `40401` | 详情对应的印记不存在或不可见 |
| `415` | `41501` | 发布请求使用不支持的 Content-Type |
| `422` | `42201` | 标题或正文命中敏感词，页面展示响应 `message` |
| `500` | `50001` | 服务异常或数据库写入失败，发布事务回滚 |

页面自动重试或再次提交属于新的发布请求。网络中断后应先刷新首页确认是否已经发布。

## 管理后台接口

以下接口都需要 `Authorization: Bearer <token>`，且调用者当前必须是启用的管理员（`ACTIVE`、`ADMIN`）。

成功统一返回 HTTP `200` 和 `ApiResponse<T>`。ID 在响应中使用字符串，路径中的 `id` 为正整数。所有接口共用下列错误。

运营日报、运营问答和举报 AI 建议为 Week 3 新增接口，当前状态为可联调。

| HTTP 状态 | 业务错误码 | 场景 |
| --- | --- | --- |
| `401` | `40101` | 缺少有效 JWT、JWT 已过期或密码已修改 |
| `403` | `40301` | 当前账号为启用的普通用户 |
| `500` | `50001` | 服务端异常 |

### 分页

用户列表和印记列表共用以下查询参数。

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `page` | 整数 | 否 | `1` | 页码，范围 `1` 至 `100000` |
| `pageSize` | 整数 | 否 | `20` | 每页条数，范围 `1` 至 `50` |

响应的 `data.items` 为当前页数组，`total` 为筛选后、分页前的总条数，`page` 和 `pageSize` 为本次使用的分页值。空页返回 `items: []`。列表按各自的时间字段倒序，同一时间按 ID 倒序。

### 后台用户查询

`GET /api/admin/users`

只查询角色为 `USER` 的账号。默认包含启用和禁用账号，按账号创建时间倒序。查询参数可以和分页参数组合使用。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `keyword` | 字符串 | 否 | 去除首尾空白后，按用户名或昵称做包含匹配。空字符串等同于省略，最多 `100` 个字符。 |
| `status` | 字符串 | 否 | `ACTIVE` 或 `DISABLED`。省略时查询两种状态。 |

```http
GET /api/admin/users?keyword=%E5%B0%8F%E6%9E%97&status=ACTIVE&page=1&pageSize=20
```

`items` 中每项包含字符串字段 `id`（用户 ID）、`username`、`nickname`、`status` 和 `createdAt`（账号创建时间）。

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "items": [
      {
        "id": "12",
        "username": "lin",
        "nickname": "小林",
        "status": "ACTIVE",
        "createdAt": "2026-11-24 09:30:00"
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20
  }
}
```

分页参数无效、关键词超长或账号状态不在允许值内时，返回 HTTP `400` / `40001`。

### 后台印记列表

`GET /api/admin/posts`

默认返回公开和私密印记中的已发布、已下架内容，按发布时间倒序。两个筛选条件可同时使用，已删除印记始终排除。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `visibility` | 字符串 | 否 | `PUBLIC` 或 `PRIVATE`。省略时查询两种可见性。 |
| `status` | 字符串 | 否 | `PUBLISHED` 或 `OFFLINE`。省略时查询两种状态。 |

```http
GET /api/admin/posts?visibility=PRIVATE&status=PUBLISHED&page=1&pageSize=20
```

| 列表项字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | 字符串 | 印记 ID |
| `title` | 字符串 | 标题 |
| `author` | 对象 | `id` 和 `nickname` 为字符串，`avatarUrl` 为字符串或 `null` |
| `visibility` | 字符串 | `PUBLIC` 或 `PRIVATE` |
| `status` | 字符串 | `PUBLISHED` 或 `OFFLINE` |
| `createdAt` | 字符串 | 发布时间 |

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "items": [
      {
        "id": "42",
        "title": "图书馆自习",
        "author": {"id": "12", "nickname": "小林", "avatarUrl": null},
        "visibility": "PRIVATE",
        "status": "PUBLISHED",
        "createdAt": "2026-11-24 14:20:00"
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20
  }
}
```

分页或筛选参数无效时，返回 HTTP `400` / `40001`。

### 后台印记详情

`GET /api/admin/posts/{id}`

路径参数 `id` 为必填的印记 ID。详情和列表的可见范围相同，管理员可以打开私密或已下架印记。

```http
GET /api/admin/posts/42
```

`data` 包含印记列表项的所有字段，另有以下字段。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `content` | 字符串 | 正文 |
| `imageUrl` | 字符串或 `null` | 图片地址。无图时为 `null`。 |
| `tags` | 对象数组 | 每项包含字符串 `id` 和 `name`。无标签时为 `[]`。 |
| `mood` | 字符串或 `null` | 心情 |
| `campusLocation` | 字符串或 `null` | 校园地点 |

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "42",
    "title": "图书馆自习",
    "content": "今天在图书馆完成软件工程项目。",
    "author": {"id": "12", "nickname": "小林", "avatarUrl": null},
    "imageUrl": "https://example.test/uploads/library.jpg",
    "tags": [{"id": "1", "name": "学习"}],
    "mood": "平静",
    "campusLocation": "图书馆",
    "visibility": "PRIVATE",
    "status": "PUBLISHED",
    "createdAt": "2026-11-24 14:20:00"
  }
}
```

印记 ID 格式无效时返回 HTTP `400` / `40001`。印记不存在或已删除时返回 HTTP `404` / `40401`。

### 下架印记

`PATCH /api/admin/posts/{id}/status`

路径参数 `id` 为必填的印记 ID。请求使用 `Content-Type: application/json`，请求体中的 `status` 为必填字符串，取值为 `OFFLINE`。

```http
PATCH /api/admin/posts/42/status
Content-Type: application/json

{"status": "OFFLINE"}
```

公开和私密的已发布印记都可以下架。重复下架仍返回成功。成功响应的 `data.id` 是字符串形式的印记 ID，`data.status` 为 `OFFLINE`。

```json
{
  "code": 0,
  "message": "success",
  "data": {"id": "42", "status": "OFFLINE"}
}
```

印记 ID、JSON 请求体或状态值无效时返回 HTTP `400` / `40001`。印记不存在或已删除时返回 HTTP `404` / `40401`。请求内容类型不受支持时返回 HTTP `415` / `41501`。

```json
{
  "code": 40401,
  "message": "印记不存在或已不可见",
  "data": null
}
```

下架后的印记仍可在后台列表和详情中查看。普通用户刷新首页或搜索时看不到该印记，直接请求详情、评论列表或发表评论也会被拒绝。

### 后台评论查询

`GET /api/admin/comments`

查询已发布评论，包含已下架印记下的评论。已删除评论和已删除印记排除。可按 `keyword`（评论正文、作者昵称或印记标题）、`postId`、`authorId` 筛选，并使用[分页](#分页)参数。列表按发布时间和 ID 倒序。

```http
GET /api/admin/comments?keyword=晚霞&postId=42&page=1&pageSize=20
```

| 列表项字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | 字符串 | 评论 ID |
| `postId` | 字符串 | 所属印记 ID |
| `postTitle` | 字符串 | 所属印记标题 |
| `parentId` | 字符串或 `null` | 父评论 ID。一级评论为 `null`。 |
| `content` | 字符串 | 评论正文。纯图片评论为空字符串。 |
| `author` | 对象 | `id` 和 `nickname` 为字符串，`avatarUrl` 为字符串或 `null` |
| `createdAt` | 字符串 | 发布时间 |
| `imageUrls` | 字符串数组 | 评论图片。无图时为 `[]`。本地图片返回带访问票据的地址，管理员可以预览已下架或非公开印记下的评论图。 |

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "items": [
      {
        "id": "81",
        "postId": "42",
        "postTitle": "图书馆晚霞",
        "parentId": null,
        "content": "",
        "author": {"id": "18", "nickname": "小雨", "avatarUrl": null},
        "createdAt": "2026-11-24 19:00:00",
        "imageUrls": ["https://example.test/api/files/assets/12345678-1234-1234-1234-123456789abc.png?ticket=example"]
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20
  }
}
```

分页或筛选参数无效时，返回 HTTP `400` / `40001`。

### 后台基础统计

`GET /api/admin/statistics`

无需请求参数。返回三个非负整数，按全量数据统计，与列表当前的筛选和分页无关。

| 字段 | 统计口径 |
| --- | --- |
| `userCount` | 启用和禁用的普通用户总数，排除管理员。 |
| `postCount` | 公开和私密印记中已发布、已下架的总数，排除已删除印记。 |
| `commentCount` | 上述印记下未删除的评论总数，包含已下架印记的未删除评论。 |

```http
GET /api/admin/statistics
```

```json
{
  "code": 0,
  "message": "success",
  "data": {"userCount": 12, "postCount": 18, "commentCount": 27}
}
```

下架操作不影响这三个统计值。鉴权和服务端错误见本节共用错误码。

### 运营日报

`GET /api/admin/agent/daily-brief`

无请求参数和请求体。每次请求都按当前数据重新生成，不使用缓存。

成功响应：

```json
{
  "summary": "今日新增印记 12 条，待处理举报 5 条；近 7 日最活跃的是杜鹃山落羽杉（8 条）。",
  "stats": {
    "todayPosts": 12,
    "pendingReports": 5,
    "activeSpots": [
      { "id": "3", "name": "杜鹃山落羽杉", "postCount": 8 }
    ]
  },
  "generatedAt": "2026-12-08 21:00:00",
  "source": "LLM"
}
```

| 字段 | 说明 |
| --- | --- |
| `summary` | 给管理员看的今日摘要，前端直接展示 |
| `todayPosts` | 今日新增并已发布的印记数 |
| `pendingReports` | 当前待处理举报数 |
| `activeSpots` | 近 7 日发布印记最多的风物点位，最多 3 个 |
| `generatedAt` | 本次统计的生成时间 |
| `source` | `LLM` 或 `FALLBACK` |

`activeSpots` 每项包含 `id`、`name` 和 `postCount`。没有活跃点位时返回 `[]`。统计数字按当前数据计算。

模型不可用时，`summary` 返回固定摘要，`source` 为 `FALLBACK`。

错误码：

| HTTP 状态 / 业务码 | 场景 |
| --- | --- |
| `401 / 40101` | 缺少有效登录身份 |
| `403 / 40301` | 当前账号不是管理员 |
| `503 / 50301` | 数据库等基础服务暂不可用。模型不可用仍返回 200 和 `FALLBACK` |

### 运营问答

`POST /api/admin/agent/query`

请求字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `question` | 字符串 | 是 | 管理员的问题，去除首尾空白后 1 到 500 字 |

```json
{
  "question": "今天举报最多的是哪类内容？"
}
```

成功响应：

```json
{
  "summary": "今天举报最多的是评论类内容，共 8 条；其中 3 条命中高风险关键词，建议优先人工复核。",
  "source": "FALLBACK"
}
```

| 字段 | 说明 |
| --- | --- |
| `summary` | 给管理员看的回答，前端直接展示 |
| `source` | `LLM` 或 `FALLBACK` |

可回答的范围限于运营数据：今日印记、待处理举报、近 7 日活跃风物和举报概况。超出范围时，`summary` 说明只能回答运营数据。

模型不可用时，按问题里的关键词返回对应统计摘要；没有命中关键词时返回通用日报摘要。`source` 为 `FALLBACK`。

错误码：

| HTTP 状态 / 业务码 | 场景 |
| --- | --- |
| `400 / 40001` | `question` 缺失、全空白或超过 500 字 |
| `401 / 40101` | 缺少有效登录身份 |
| `403 / 40301` | 当前账号不是管理员 |
| `503 / 50301` | 数据库等基础服务暂不可用。模型不可用仍返回 200 和 `FALLBACK` |

### 举报 AI 建议

`POST /api/admin/reports/{reportId}/ai-suggest`

无请求体。举报记录存在即可查询，不限当前状态，建议只读，不会改变举报状态、下架内容或通知用户。

成功响应：

```json
{
  "riskLevel": "HIGH",
  "suggestion": "内容命中隐私泄露关键词，建议下架该印记并保留举报记录。",
  "recommendedAction": "OFFLINE",
  "source": "FALLBACK"
}
```

| 字段 | 说明 |
| --- | --- |
| `riskLevel` | `LOW`、`MEDIUM` 或 `HIGH` |
| `suggestion` | 给管理员看的处理建议 |
| `recommendedAction` | 建议动作，仅作展示，不会自动执行 |
| `source` | `LLM` 或 `FALLBACK` |

`recommendedAction` 的取值：

| 值 | 含义 |
| --- | --- |
| `OFFLINE` | 建议下架印记 |
| `DELETE_COMMENT` | 建议删除评论 |
| `REJECT` | 建议驳回举报 |
| `NONE` | 信息不足，建议人工复核 |

模型不可用时，按举报对象和关键词给出固定建议。命中违法、色情、暴力或隐私泄露时给 `HIGH`；命中广告、辱骂或引战时给 `MEDIUM`；其他情况给 `LOW` 和 `NONE`。

错误码：

| HTTP 状态 / 业务码 | 场景 |
| --- | --- |
| `401 / 40101` | 缺少有效登录身份 |
| `403 / 40301` | 当前账号不是管理员 |
| `404 / 40401` | 举报不存在 |
| `503 / 50301` | 数据库等基础服务暂不可用。模型不可用仍返回 200 和 `FALLBACK` |

## 第二周新增与扩展接口契约大纲

> 各后端模块负责人在开发对应模块时，直接在本节对应子表下方按末尾《单个接口记录模板》补充请求/响应示例，保持路径前缀与枚举统一。所有 `BIGINT` ID 一律使用字符串传输。

### 1. 账号扩展、关注与好友关系

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 普通用户注册 | POST | `/api/auth/register` | 公开 |
| 修改登录密码 | PUT | `/api/users/me/password` | 需登录 |
| 修改个人资料与兴趣标签 | PUT | `/api/users/me/profile` | 需登录 |
| 查看他人公开主页（含同频度） | GET | `/api/users/{id}/profile` | 需登录 |
| 关注 / 取消关注用户 | POST / DELETE | `/api/users/{id}/follow` | 需登录 |
| 关注列表 / 粉丝列表 | GET | `/api/users/{id}/following`、`/followers` | 需登录 |
| 发起好友申请 / 申请列表 | POST / GET | `/api/friends/requests` | 需登录 |
| 审批好友申请（通过/拒绝） | PATCH | `/api/friends/requests/{id}` | 需登录 |
| 好友列表 / 解除好友 | GET / DELETE | `/api/friends`、`/api/friends/{friendId}` | 需登录 |

本批已实现注册、修改密码、资料替换、当前用户扩展、公开主页、关注与好友接口。同频度由 CAX 模块计算，本模块主页不返回虚构同频分数。

#### 注册

`POST /api/auth/register` 公开，JSON 必填字符串 `username/password/nickname`。用户名、昵称去除首尾空白，非空，分别最多 50 个 Unicode 字符。密码保留原样，至少 8 个 Unicode 字符，最多 72 个 UTF-8 字节，不能为空白。角色固定为 `USER`，客户端传入角色不会赋予权限。成功 HTTP 200，`data` 与登录相同（`token` 和 `user`）。密码仅存 BCrypt 哈希。

```json
{"username":"student_new","password":"example-password","nickname":"新同学"}
```

字段缺失、类型错误、长度不符返回 `400/40001`；数据库唯一约束拒绝重名返回 `409/40901`。用户名重名遵循数据库排序规则（默认 utf8mb4_unicode_ci）。注册也忽略请求中遗留的 Bearer 令牌。

#### 修改密码

`PUT /api/users/me/password` 需登录，请求：

```json
{"oldPassword":"old-password","newPassword":"new-password"}
```

两个字段必须为字符串。原密码非空且最多 72 个 UTF-8 字节；普通登录、管理员登录及改密均要求密码为有效 Unicode 文本，不会替换、裁剪或归一化密码。新密码同注册的 8 字符/72 字节限制。成功响应 `{"code":0,"message":"success","data":null}`，客户端清除旧令牌并重新登录。校验原密码后，在同一事务中按原哈希条件更新密码并递增版本，所有旧令牌返回 `401/40101`。原密码错误返回 `400/40002`，保留当前登录并提示重试；并发凭据变化返回 `409/40901`，请重新登录重试。输入错误 `400/40001`，禁用账号 `403/40302`。

#### 完整替换资料与兴趣

`PUT /api/users/me/profile` 需登录，采用完整替换语义：昵称必填，省略或 null 的头像、简介会清空；省略或 null 的 `tagIds` 会清空兴趣。

```json
{"nickname":"小光","avatarUrl":"/uploads/avatar.png","bio":"校园摄影与自习","tagIds":["1","2"]}
```

昵称去除首尾空白后非空、最多 50 字符。头像、简介仅接受字符串或 null，去除首尾空白后分别最多 500/300 字符；空串按 null 处理。头像支持 HTTP(S)（有主机且无用户信息）或单斜杠开头站内路径，不接受其他协议。`tagIds` 最多 5 项，ID 为正整数 BIGINT 字符串，去重后替换；不存在或停用标签返回 `400/40001`。资料和兴趣在同一事务更新，任何失败整体回滚。成功 `data` 与 `GET /api/users/me` 一致。

```json
{"code":0,"message":"success","data":{"id":"2","username":"student_a","nickname":"小光","avatarUrl":"/uploads/avatar.png","role":"USER","bio":"校园摄影与自习","interests":[{"id":"1","name":"学习"},{"id":"2","name":"摄影"}]}}
```

#### 公开主页

`GET /api/users/{id}/profile` 需登录，路径 ID 为正整数 BIGINT。成功例：

```json
{"code":0,"message":"success","data":{"id":"3","nickname":"小频","avatarUrl":null,"bio":null,"interests":[],"followingCount":1,"followerCount":1,"friendCount":1,"following":true,"followedBy":true,"mutual":true,"friend":true}}
```

`following/followedBy/friend` 均相对当前访问者，`mutual` 为双向关注。自己访问自己时关系标记均为 false；关系计数仅统计启用账号且排除自己。主页不含用户名、角色、密码、凭据版本。不存在、禁用或不可用用户返回 `404/40401`；无效路径参数 `400/40001`。所有需登录接口共享 `401/40101` 与 `403/40302` 认证约定。

账号版本升级：已有 V2 数据库缺少账号版本列时执行一次 `database/migrate_week2_account.sql`，只新增 `user.credential_version BIGINT NOT NULL DEFAULT 0`。第一周已有数据库按顺序执行 `database/migrate_v1_to_v2.sql` → `database/schema.sql`，然后核对 `user.credential_version`，仅在缺列时运行 `database/migrate_week2_account.sql`。保留原有账号、印记和评论。全新数据库直接执行更新后的 `database/schema.sql`（演示数据可选执行 `database/seed.sql`），无需运行任何升级脚本；升级脚本均按指定版本执行一次。WebSocket 通过公开 `AccountAuthentication.authenticate(Jwt)` 复用状态、角色、版本校验；调用者先用配置的 `JwtDecoder` 校验签名、issuer 和有效期，禁用会抛出 `DisabledException`，其他不可用状态或版本不符抛出 `InvalidBearerTokenException`。

#### 关注与好友

以下接口全部需登录，仅支持 ACTIVE 的 USER/ADMIN。所有列表使用 `page`（默认 1，1–100000）、`pageSize`（默认 20，1–50）；返回 `data={items,total,page,pageSize}`，时间为 `yyyy-MM-dd HH:mm:ss`，ID 全部为字符串。路径 ID 须为正 BIGINT。输入、分页或枚举无效返回 `400/40001`，目标用户不存在或不可用返回 `404/40401`。

`POST /api/users/{id}/follow` 建立当前用户到目标的关注；`DELETE /api/users/{id}/follow` 取消关注。均返回 `data:null`，重复调用成功且不会重复写入；新增关注边时才向目标发送 FOLLOW 通知，取消后重新关注会产生新通知。实现直接按唯一键插入并依据实际新增行数发送通知，不先锁定不存在的关注键。不可关注自己（400），目标须启用（404）。`GET /api/users/{id}/following` 与 `GET /api/users/{id}/followers` 返回启用用户，按关注时间、用户 ID 倒序：

```json
{"code":0,"message":"success","data":{"items":[{"id":"3","nickname":"小频","avatarUrl":null}],"total":1,"page":1,"pageSize":20}}
```

`POST /api/friends/requests` 请求体如下。`receiverId` 必须为正 BIGINT 的字符串，`message` 可省略或 null，否则必须为字符串且最多 200 个 Unicode 字符。申请和 FRIEND_REQUEST 通知在同一事务提交。

```json
{"receiverId":"3","message":"一起学习吧"}
```

```json
{"code":0,"message":"success","data":{"id":"12","senderId":"2","receiverId":"3","message":"一起学习吧","status":"PENDING","createdAt":"2026-11-29 12:30:00","updatedAt":"2026-11-29 12:30:00"}}
```

不可申请自己（400）；已是好友、同向重复待处理申请、反向已有待处理申请均返回 `409/40901`。双方用户行按 ID 升序加锁后检查好友关系，再直接插入申请；数据库以无序用户对的 PENDING 唯一约束拒绝同向/反向重复，不对不存在的待处理范围加锁。拒绝的申请可以重新发起；ACCEPTED 历史在解除好友后也不妨碍新申请。

`GET /api/friends/requests?direction=incoming&status=PENDING` 仅查询当前用户收到的申请；`direction=outgoing` 查询本人发出的申请，默认 incoming。省略 `status` 返回所有状态，指定时只支持 `PENDING/ACCEPTED/REJECTED`。分页排序为创建时间、申请 ID 倒序，`items` 的对象结构同创建响应，保留历史申请。

`PATCH /api/friends/requests/{id}` 请求 `{"action":"ACCEPT"}` 或 `{"action":"REJECT"}`，返回更新后的申请对象。仅接收者可审批，其他用户 `403/40301`，申请不存在 `404/40401`。接受时同一事务写入双向 friendship、更新申请并向发起者发送 FRIEND_ACCEPTED 通知；重复相同决定成功且不重复通知，不同决定 `409/40901`。解除好友后重试旧 ACCEPT 仍返回历史 ACCEPTED，但不会重新建立好友关系。审批先按用户 ID 升序锁双方，再锁定并重新读取申请最新状态。新接受操作直接尝试插入双向关系，须恰好新增两行；若已存在单边或双边残留，返回 `409/40901` 并回滚本次新增，不静默补齐。此规则避免不同用户对在同一索引空隙中先查缺失好友键再插入导致死锁。

`GET /api/friends` 返回当前用户的启用好友（仅双向 friendship 同时存在才算好友），分页元素结构同关注列表。`DELETE /api/friends/{friendId}` 在同一事务删除双向关系，返回 `data:null`；重复删除成功，也可清理禁用或已不存在目标的残留关系。不可删除自己（400）。删除与审批共享同一用户对锁，保证并发时始终同时存在或同时删除两行。

#### 好友约束升级与并发验证

`friend_request.pending_low/pending_high` 是数据库生成的可空 BIGINT 列：仅 `status='PENDING'` 时分别取 `LEAST(sender_id,receiver_id)`、`GREATEST(sender_id,receiver_id)`，终态自动为 NULL；`uk_friend_request_pending_pair` 对两列唯一。应用不维护重复状态字段；约束允许任意多条已接受/拒绝历史，只限制每对用户一条待处理申请。

- 全新数据库直接运行当前 `database/schema.sql`（可选种子），已包含此约束，无需增量脚本。
- V1 数据库依次运行 同一版本的 `migrate_v1_to_v2.sql` → `schema.sql`，检查 `user.credential_version` 后仅在缺列时运行 `migrate_week2_account.sql`，保留原数据。当前 schema 已创建带约束的好友申请表及带加入边界的聊天表，**不要再运行**好友或聊天增量脚本。
- 较早 V2 数据库仅在约束尚不存在时运行一次 `database/migrate_week2_relationships.sql`；账号、聊天各自的增量按已有版本另行执行一次。执行前先连接并选定目标数据库（脚本不含 USE）。好友迁移是一个 ALTER，不修改或删除申请历史。若已存在同一无序用户对的多条 PENDING，唯一约束会明确失败；按脚本注释的分组查询定位，人工核对业务状态后再迁移，不自动丢弃重复历史。

关系/通知测试默认真实 H2，可通过 `RELATIONSHIP_TEST_DB_URL/RELATIONSHIP_TEST_DB_USER/RELATIONSHIP_TEST_DB_PASSWORD` 指向独立 `moment_week2_test_*` MySQL 数据库。旧测试库先应用上述好友增量一次；夹具可在同库重复运行，仅清理自有用户 1001–1006 的关联行。MySQL 专用的三个不同用户对并发回归使用 BEFORE INSERT 触发器和 GET_LOCK 门控，要求测试账号有 TRIGGER 权限；启用 binlog 的隔离实例还须已允许创建触发器（如 `log_bin_trust_function_creators=1`）。不要为测试修改共享团队服务器的配置；项目测试代码不修改任何服务器全局变量。触发器与命名锁在 finally 中清理，生产代码没有测试门控或通用死锁重试。

#### 跨模块关系查询与锁

其他模块注入公开具体类 `UserRelationshipService`，调用 `isFollowing(from,to)`、`isMutual(a,b)`、`isFriend(a,b)` 或 `relationships(viewer,Collection<Long> otherIds)`。批量最多 100 项（含重复输入），正 ID；空集合返回空 Map。一次 SQL 取得整批标记，无 N+1 查询；无效、禁用、非 USER/ADMIN 或不存在账号的标记为 false，自己对自己的标记为 false。`Relationship(following,followedBy,friend)` 为公开 record，`mutual()` 计算双向关注，好友要求两行同时存在。个人主页复用此查询，计数也排除不可用账号与单边好友残留。

```java
Map<Long, Relationship> flags = relationships.relationships(viewerId, List.of(3L, 4L));
boolean mayChat = flags.get(3L).friend() || flags.get(3L).mutual();
```

公开 `UserLocks.lockPair(a,b)` / `lockUsers(Collection<Long>)` 只允许在已有事务中调用（MANDATORY），接受最多 100 个正 ID；去重后按升序逐行锁 `user`，不返回数据库模型，也不检查状态、角色或访问权限。所有关系写入必须先持有用户锁；聊天模块也必须先锁用户，再锁会话，调用方自行校验身份与业务权限。

### 2. 多媒体印记扩展、评分、回响与二级评论

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 短视频上传（MP4）与读取 | POST / GET | `/api/files/videos`、`/api/files/videos/{name}` | 上传需登录 / 读取公开 |
| 编辑 / 删除本人印记 | PUT / DELETE | `/api/posts/{id}` | 需登录（仅作者本人） |
| 首页分栏流（`tab=latest/following/similar/hot/circle`） | GET | `/api/posts` | 需登录 |
| 多条件组合搜索（扩展日期/心情/地点/媒体/圈子/排序） | GET | `/api/posts/search` | 需登录 |
| 印记评分（1～5 星） | PUT | `/api/posts/{id}/rating` | 需登录 |
| 时光回响与收藏切换（`RESONATE/WARM/FUNNY/CHEER/FAVORITE`） | POST / DELETE | `/api/posts/{id}/reactions` | 需登录 |
| 发表二级回复 / 删除本人评论 | POST / DELETE | `/api/posts/{id}/comments`、`/api/comments/{commentId}` | 需登录 |
| [举报印记或评论](modules/week2-circle-admin-agent.md#举报与处理) | POST | `/api/reports` | 需登录 |

### 3. 个人记忆四件套（时光轴 / 故事集 / 胶囊 / 年报）

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 个人四维时光轴（时间归档/去年今日/心情统计/校园足迹） | GET | `/api/memories/timeline` | 需登录 |
| 我的收藏与回响列表 | GET | `/api/memories/favorites` | 需登录 |
| 时光胶囊列表（未到期隐藏正文与媒体） | GET | `/api/memories/capsules` | 需登录 |
| 年度拾光报告统计数据 | GET | `/api/memories/annual-report` | 需登录 |
| 故事集列表 / 创建故事集 | GET / POST | `/api/stories` | 需登录 |
| 故事集详情 / 编辑 / 删除 | GET / PUT / DELETE | `/api/stories/{id}` | 需登录（作者或好友协作者可添加印记） |
| 管理故事集好友协作者与印记编排 | POST / DELETE | `/api/stories/{id}/collaborators`、`/posts` | 需登录 |

### 4. 同频圈子、话题、共振、双人时光线与校园搭子

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| [同频话题列表 / 详情与聚合印记](modules/week2-circle-admin-agent.md#公开话题聚合) | GET | `/api/topics`、`/api/topics/{tagId}` | 需登录 |
| [同频圈子列表 / 创建圈子 / 圈子详情](modules/week2-circle-admin-agent.md#圈子查询与成员操作) | GET / POST | `/api/circles`、`/api/circles/{id}` | 需登录 |
| 加入 / 退出圈子 | POST / DELETE | `/api/circles/{id}/members`、`/api/circles/{id}/members/me` | 需登录 |
| 编辑圈资料 | PUT | `/api/circles/{id}` | 圈主或圈管理员 |
| 置顶 / 移除圈内印记 | PUT / DELETE | `/api/circles/{id}/posts/{postId}/pin`、`/api/circles/{id}/posts/{postId}` | 圈主或圈管理员 |
| [查询和处理圈内举报](modules/week2-circle-admin-agent.md#举报与处理) | GET / PATCH | `/api/circles/{id}/reports`、`/api/circles/{id}/reports/{reportId}` | 圈主或圈管理员。评论举报列表项含 `imageUrls` |
| 同频用户推荐列表（含加权同频度与共同点） | GET | `/api/social/similar-users` | 需登录 |
| 时光共振聚合列表 | GET | `/api/social/resonances` | 需登录 |
| 共振卡片内的公开印记 | GET | `/api/social/resonances/posts?kind=LOCATION&label=图书馆&eventDay=2026-11-26` | 需登录，kind 为 LOCATION 或 TOPIC，支持 page、pageSize |
| 好友/互关用户双人时光线 | GET | `/api/social/dual-timeline/{otherUserId}` | 需登录 |
| 校园搭子招募列表 / 发布 / 报名参与 | GET / POST | `/api/buddies`、`/api/buddies/{id}/signup` | 需登录 |

### 5. 即时通讯（好友单聊 + 拉群聊）与站内通知

| 功能 | 方法 / 协议 | 路径 | 权限 |
| --- | --- | --- | --- |
| 实时聊天连接（仅首帧 AUTH 携带 JWT） | WebSocket | `/ws/chat` | 需登录 |
| 会话列表 / 发起单聊或勾选好友拉群聊 | GET / POST | `/api/chats/conversations` | 需登录 |
| 成员名册 / 群聊改名 / 邀请好友 / 退群 | GET / PATCH / POST / DELETE | `/api/chats/conversations/{id}/members` | 当前成员；改名仅群主 |
| 群主移出其他成员 | DELETE | `/api/chats/conversations/{id}/members/{userId}` | 当前群主 |
| 历史消息分页 / HTTP 发送消息兜底 / 标记已读 | GET / POST / PUT | `/api/chats/conversations/{id}/messages` | 会话成员 |
| 站内通知列表 / 未读总数 / 一键已读 | GET / PUT | `/api/notifications`、`/api/notifications/read-all` | 需登录 |

#### 聊天 HTTP（已实现）

所有接口均需 Bearer JWT。身份只取 `CurrentUserProvider`，请求中的 `senderId` 等身份字段不能覆盖当前用户。所有 ID 输入/输出均为正整数字符串；禁止数字 JSON、空串、前导零、负数和超出 BIGINT 范围。枚举大小写严格，日期为 `yyyy-MM-dd HH:mm:ss`。

| 方法和路径（前缀 `/api/chats/conversations`） | 请求 | 响应 `data` / 规则 |
| --- | --- | --- |
| GET 空路径 | `page=1&pageSize=20`，pageSize 1–50 | `{items,total,page,pageSize}`；仅当前成员会话；最后消息时间降序，同时间会话 ID 降序 |
| POST 空路径 | `{"type":"DIRECT","userId":"3"}` | 单聊会话；对方须为当前启用的双向好友且不能是自己，已有私聊返回原会话 |
| POST 空路径 | `{"type":"GROUP","name":"复习小组","memberIds":["3","4"]}` | 群聊会话；1–49 位不同的启用好友，加创建者最多 50 人，创建者为 OWNER |
| GET `/{id}/members` | 无 | 最多 50 人名册 `[{user:{id,nickname,avatarUrl},role,active}]`，按用户 ID 升序；私聊也可读取自己的名册 |
| PATCH `/{id}/members` | `{"name":"新的群名称"}` | null；仅群主，群名称非空白、最多 100 Unicode 字符 |
| POST `/{id}/members` | `{"userIds":["4","5"]}` | null；任意当前群成员可邀请自己的启用好友，1–49 个不同 ID；已在群中者幂等，不重置加入边界或已读位置 |
| DELETE `/{id}/members` | 无 | null；退出当前群聊 |
| DELETE `/{id}/members/{userId}` | 无 | null；群主移出其他成员，支持移出禁用账号；移出自己应使用退群接口 |
| GET `/{id}/messages` | `beforeId` 可选、`pageSize=20`（1–50） | `{items,hasMore,nextBeforeId}`，按消息 ID 倒序；有下一页时把 `nextBeforeId` 原样传入 `beforeId` |
| POST `/{id}/messages` | `{"messageType":"TEXT","content":"你好"}` | 新消息；非空白且最多 2000 Unicode 字符 |
| POST `/{id}/messages` | `{"messageType":"IMAGE","content":"http://localhost:8080/api/files/images/<uuid>.png"}` | 新消息；最多 500 字符，只接受本站配置的公共图片地址或 `/api/files/images/<uuid>.png`，发送时按图片下载接口的同一规则确认文件存在且可公开读取。受保护或不存在的图片返回 `404/40401`，不写入聊天记录；不请求外部 URL |
| POST `/{id}/messages` | `{"messageType":"POST_CARD","refPostId":"12"}` | 分享当前账号可读的印记。无权分享时返回 `403/40301`，不写消息 |
| PUT `/{id}/messages` | `{"lastReadMessageId":"123"}` | `{lastReadMessageId,unreadCount}`；必须为本会话、本轮成员期间的真实消息，单调递增 |

**发送超时与重试**

HTTP 发送消息与 WebSocket `SEND` 共用可选字段 `clientMessageId`（1–64 位英文字母、数字、短横线或下划线）。客户端在首次发送时生成，例如 UUID。重发、重连或切换传输方式时沿用原值。用户再次主动发送，即使正文相同，也要生成新值。

```json
{"messageType":"TEXT","content":"你好","clientMessageId":"a9080d0a-93ca-42c1-b35f-ad184396d81a"}
```

- 同一发送人在同一会话中重试，后端重新校验权限。命中原记录时返回原消息 ID，不再写入、推送或增加未读数。对同一标识发送不同的有效内容，或试图重放上次入群期间的消息，返回 `409/40901`。收到冲突后先核对历史记录。
- 未提供该字段的旧客户端，只有同一 WebSocket 连接中带相同 `requestId` 的重复发送能识别。重连后请求序号可重新开始。无标识的 HTTP 请求按新消息处理。
- 单实例在内存中保存最近 8192 条带标识的发送记录，仅保存标识和消息 ID。实例重启、记录淘汰或请求被路由到其他实例后，先核对历史记录再决定是否重发。

会话对象示例：

```json
{"id":"8","type":"DIRECT","name":null,"ownerId":null,"avatarUrl":null,"peer":{"id":"3","nickname":"小频","avatarUrl":null},"readOnly":false,"unreadCount":1,"lastMessage":{"id":"123","conversationId":"8","senderId":"3","messageType":"TEXT","content":"你好","refPostId":null,"postCard":null,"cardAvailable":false,"createdAt":"2026-11-29 15:00:00"},"lastMessageAt":"2026-11-29 15:00:00"}
```

群聊 `peer=null`，`ownerId` 为当前群主 ID。没有本轮成员可见消息时 `lastMessage/lastMessageAt=null`。未读数仅统计别人发送、且消息 ID 大于已读位置和加入边界的消息；自己发送的消息不计入未读。历史游标使用独占 `id<beforeId`，分页期间新增消息不会造成旧消息重复或跳过。无下一页时 `nextBeforeId=null`；不使用偏移量分页历史。

私聊使用排序后的 `minId:maxId` 唯一键，先以服务端固定字段 `INSERT IGNORE`，再对已有行执行当前锁定读取，避免不同好友对在同一唯一索引空隙中先查后插导致死锁。用户行锁使同一好友对并发发起得到同一会话及两条成员记录；仅实际插入成功的事务创建成员并发布会话事件。解除好友后双方仍可读历史、标已读，列表 `readOnly=true`；发送、再次发起私聊和实时投递均受当前好友关系限制。私聊不能执行群聊管理操作。群聊发送与踢人/退群/邀请使用同一会话行锁；所有写入先按 ID 升序锁用户，再锁会话，不在传输层复制规则。写入授权使用 `ActiveAccounts.requireActiveLocked`、`UserRelationshipService.friendsLocked` 的当前锁定读取（已有事务且已持有全部相关用户锁），成员/名册/加入边界也用当前锁定读取，避免外层 MySQL REPEATABLE READ 旧快照沿用已撤销权限。

新邀请、被踢后重新邀请、退群后重新加入均记录加入时当前最大消息 ID，且把初始已读位置设为该边界。历史、最后消息、未读和实时投递仅允许消息 `id>joined_after_message_id`。重新加入只保留**最新一轮成员期间**的可访问历史，上一轮成员期间的消息也不再显示；数据库消息本身保留。重复邀请已有成员不改变这些位置。退群先收集候选成员并按升序锁住候选用户，再锁会话；在当前锁定名册中选择继任者。等待期间若新加入的继任者未在预锁集合中，返回 `409/40901`，不提交退群或群主变化，调用方应在新事务中重试。该流程也适用于等待期间成为群主的退群成员。群主离开时原子转移给当前剩余成员中 ID 最小者（包含禁用账号；禁用期间仍不能操作，恢复后可继续管理）；无人剩余则 owner 置 null、成员清空，群结束且不可访问，原消息不删除。

错误约定：参数/枚举/长度错误 `400/40001`；已存在会话的非成员、非群主、非好友操作 `403/40301`；不存在会话或指定消息、跨会话/加入边界之前/未来已读 ID `404/40401`。未知会话返回 404，已存在会话的非成员返回 403。登录失效 `401/40101`，认证时发现已禁用 `403/40302`。发送者无法读取引用的印记时，`POST_CARD` 返回 `403/40301`。群名/成员管理操作用于私聊时返回 `400/40001`。退群遇到未预锁的新继任者时返回 `409/40901`，可在新事务重试。

#### 跨模块聊天入口与提交事件

直接注入公开 `ChatConversations`、`ChatMembers`、`ChatMessages`；服务负责账号、成员、好友、边界、内容、事务和锁顺序。CAX 搭子模块可调用同样的入口，例如（调用者身份必须来自已验证的账号）：

```java
ChatConversation conversation = conversations.openDirect(currentUserId, buddyOwnerId);
ChatMessage message = messages.send(currentUserId, Long.parseLong(conversation.id()),
        new SendChatMessage("TEXT", "一起自习吗？", null));
// 需要多人会话时：conversations.createGroup(currentUserId, "自习搭子", activeFriendIds);
```

公开服务方法：`ChatConversations.openDirect/createGroup/list/get`，`ChatMembers.list/rename/invite/leave/kick`，`ChatMessages.send/history/markRead/unreadCount`。写入加入调用者事务；消息插入与会话最后消息时间在同一事务。领域发布 `ChatMessageCommitted(conversationId,messageId)`、`ChatReadCommitted(userId)`、`ChatConversationsChanged(userIds)`，事件只携带标识符，不携带发送者预览快照。成员变更事件也包含被移出的用户，便于失效其会话列表。

推送消费者必须使用 `@TransactionalEventListener(phase=AFTER_COMMIT)`，事务回滚不推送。使用 `ChatMessages.deliveryRecipients(conversationId)` 枚举当前成员，然后逐个调用 `delivery(recipientId,conversationId,messageId)`；后者重新校验账号、当前成员、私聊当前好友关系和本轮加入边界，被撤销的接收者返回 `Optional.empty()`，每位接收者分别解析帖子卡片。不得广播发送者的返回 DTO。`deliveryRecipients/delivery/unreadCount` 使用 REQUIRES_NEW 只读事务，让提交事件消费者看到最新状态；列表刷新应在提交后的异步消费者中调用，`list/get` 等普通领域读取会加入调用者事务，也能读取同一事务刚创建的会话。`unreadCount(userId)` 用单条聚合 SQL 统计全部当前会话，规则与列表一致，解除好友的历史未读仍统计。

#### 印记分享卡

发送 `POST_CARD` 时只保存 `refPostId`，预览由服务端生成。历史消息、会话摘要和实时推送均按查看者当时的权限读取印记。公开印记可以分享给任意会话成员；关系可见的印记仅作者、关注作者的人或双向好友可见；私密印记仅作者可见。下架、删除和未解锁的印记没有预览。

可见时返回 `cardAvailable:true` 和 `postCard:{id,title,imageUrl,author}`。公开印记可显示第一张图片，关系可见和私密印记的 `imageUrl` 为 `null`。不可见时保留消息位置，返回 `cardAvailable:false`、`postCard:null` 和 `content:"帖子暂不可用"`。取消关注后，如无其他可见关系，再读取历史消息也按此处理。

#### 聊天数据库升级

- 全新数据库：只运行当前 `database/schema.sql`，可选 `database/seed.sql`；无需运行任何第二周增量脚本。
- 第一周 V1 数据库：依次运行 同一版本的 `migrate_v1_to_v2.sql` → `schema.sql`，检查 `user.credential_version` 后仅在缺列时运行 `migrate_week2_account.sql`。当前 schema 已创建含加入边界的新聊天表；**不要再运行**聊天增量脚本。
- 旧 V2 数据库：按需运行一次 `migrate_week2_account.sql`（账号版本列），并运行一次 `migrate_week2_chat.sql`（`chat_member.joined_after_message_id BIGINT NOT NULL DEFAULT 0`）；如果账号升级已完成，只运行聊天增量。增量前应确认列尚不存在，脚本按版本执行一次。存量成员默认边界 0，保留原历史，消息不重写。

聊天集成测试默认使用真实 Spring/JDBC H2。可用 `CHAT_TEST_DB_URL/CHAT_TEST_DB_USER/CHAT_TEST_DB_PASSWORD` 指向专用 MySQL `moment_week2_test_*` 数据库，其他数据库名会被拒绝。测试仅清理自己的聊天和用户夹具关联数据，不清空全库；卡片测试替身只在测试配置注册。MySQL 唯一索引并发回归需测试用户具备 `TRIGGER` 权限；启用 binlog 的隔离测试实例需允许创建触发器（如 `log_bin_trust_function_creators=1`）。该回归只使用测试私有门控触发器和命名锁，均在 finally 中清理。

#### WebSocket 实时传输（已实现）

连接 `ws://localhost:8080/ws/chat`（上线用 `wss://`）。握手 GET 仅建立连接，**首条消息必须是 AUTH**；不接受 URL token，也不把握手 Authorization 头当作登录。无 Origin 的小程序客户端可连接；浏览器 Origin 必须在 `CORS_ALLOWED_ORIGINS` 中。默认 10 秒未认证关闭。令牌与 HTTP 相同，验证签名、issuer、exp、账号状态、角色和 credential_version；每次已认证命令及每次向该连接投递（含计数、会话失效提示）均重新校验。禁用返回 `40302`，失效、过期或凭据版本撤销返回 `40101`，随后关闭 `1008`。认证后不允许再次 AUTH 或改绑账号。到期令牌和未认证超时连接由定时维护主动关闭。

客户端命令字段直接置于 JSON 对象顶层；所有 ID 必须是正整数字符串。`requestId` 可省略，提供时须为 1–64 字符字符串，响应原样关联；服务端主动推送不含 requestId。客户端 `senderId/userId` 不作为身份依据。命令示例：

```json
{"type":"AUTH","requestId":"auth-1","token":"<登录返回的 JWT>"}
{"type":"SEND","requestId":"send-1","conversationId":"42","messageType":"TEXT","content":"你好","clientMessageId":"a9080d0a-93ca-42c1-b35f-ad184396d81a"}
{"type":"SEND","requestId":"send-2","conversationId":"42","messageType":"IMAGE","content":"http://localhost:8080/api/files/images/<已上传文件>"}
{"type":"SEND","requestId":"send-3","conversationId":"42","messageType":"POST_CARD","refPostId":"12"}
{"type":"READ","requestId":"read-1","conversationId":"42","lastReadMessageId":"101"}
{"type":"PING","requestId":"ping-1"}
```

服务端统一信封 `{type,requestId?,code,message,data?}`，成功 `code=0`，错误类型 `ERROR` 使用现有业务错误码；null 的可选字段省略。准确示例（AUTH_OK 的 expiresAt 为 UTC ISO 8601）：

```json
{"type":"AUTH_OK","requestId":"auth-1","code":0,"message":"成功","data":{"userId":"7","expiresAt":"2026-11-29T10:00:00Z"}}
{"type":"READ_OK","requestId":"read-1","code":0,"message":"成功","data":{"lastReadMessageId":"101","unreadCount":0}}
{"type":"PONG","requestId":"ping-1","code":0,"message":"成功"}
{"type":"CHAT_UNREAD_COUNT","code":0,"message":"成功","data":{"count":2}}
{"type":"NOTIFICATION_UNREAD_COUNT","code":0,"message":"成功","data":{"count":1}}
{"type":"CONVERSATIONS_CHANGED","code":0,"message":"成功"}
{"type":"ERROR","requestId":"send-1","code":40301,"message":"无权访问该会话或执行该操作"}
```

`ACK.data` 为本次 SEND 的完整 ChatMessage（与 HTTP POST 响应 data 相同）；`MESSAGE.data` 为投递对象当前有权查看的 ChatMessage，字段、字符串 ID、时间格式与 HTTP 历史一致。ACK 仅确认一次写入，MESSAGE 推送给发送者及其他当前可投递成员的所有已认证连接。ACK 与 MESSAGE 可能交错，客户端按服务端消息 `data.id` 去重；不得将 ACK 与 MESSAGE 各插入一条。文本作为纯文本展示，不执行 HTML/脚本。PING/PONG 是 JSON 应用命令。

SEND、READ 复用 HTTP 的同一业务与事务。HTTP 兜底发消息也触发 MESSAGE；只有事务提交后才进入有界异步推送队列，回滚无消息或通知推送。每位接收者在投递前分别重新读取当前权限和加入边界、分别渲染帖子卡片；不会把发送者的卡片预览广播给其他人。排队后被踢、退群、解除好友或重新加入的用户，不会收到已失去权限或旧成员期间的 MESSAGE。成员变化向受影响用户发送通用 CONVERSATIONS_CHANGED（含被移除者），不携带原群名册和私有详情；客户端刷新自己的会话列表。被移除者仍能用该连接参与其他会话。解除好友后的私聊历史仍可通过 HTTP 读取并标已读。

AUTH 后推送实际聊天和通知未读数；消息、已读和成员变化重新查询聊天未读数，通知写入及一键已读重新查询通知未读数，不累计客户端本地估值。计数与消息帧可交错。推送是在线提示；连接断开、队列满或慢客户端失败时不回滚已提交操作。重连先 AUTH，再用 HTTP 补历史、会话列表与未读数；重试发送时沿用首次发送的 `clientMessageId`，详见上文“发送超时与重试”。多实例部署需另行加入跨实例事件分发，当前推送注册表仅在单应用实例内。

资源上限默认：全局 1000 连接、每用户 5 连接、文本完整消息 16 KiB（含 UTF-8 字节检查；分片不能绕过）、单连接发送缓冲 64 KiB、发送超时 5 秒。超额连接关闭 1008；每用户认证超额先返回 `42901`。过大消息关闭 1009，二进制关闭 1003；不支持 STOMP/SockJS。格式错误、数组、错误字段类型或枚举返回 `40001`；未认证时还会关闭 1008，已认证时可修正后继续。后台推送固定 2 个工作线程、队列最多 256 个任务；队列满丢弃实时提示，HTTP/历史可恢复。部署配置和可复现测试见 backend/README.md。

`SEND POST_CARD` 与 HTTP 共用上文的分享规则。`ACK` 是发送者的预览，每个接收者的 `MESSAGE` 单独生成。

#### 站内通知（已实现）

通知 HTTP 全部需登录，从 `CurrentUserProvider` 取当前用户，不接受请求指定通知接收者。`GET /api/notifications?category=RELATION&page=1&pageSize=20` 按创建时间、通知 ID 倒序分页，省略 `category` 返回全部。支持 `INTERACTION/COMMENT/RELATION/SYSTEM`，以及胶囊页专用筛选 `CAPSULE`，大小写严格；非法分类、分页返回 `400/40001`。

```json
{"code":0,"message":"success","data":{"items":[{"id":"18","type":"FOLLOW","category":"RELATION","actor":{"id":"3","nickname":"小频","avatarUrl":null},"targetType":"USER","targetId":"3","content":"有用户关注了你","isRead":false,"createdAt":"2026-11-29 12:30:00"}],"total":1,"page":1,"pageSize":20}}
```

`actor` 可为 null；目标无引用时 `targetType/targetId` 均为 null。事件字段为 `type`，分类为独立 `category`。事件与分类映射：

| category | type |
| --- | --- |
| RELATION | FOLLOW、FRIEND_REQUEST、FRIEND_ACCEPTED |
| COMMENT | COMMENT、REPLY |
| INTERACTION | RATING、RESONATE、WARM、FUNNY、CHEER、FAVORITE、REACTION |
| SYSTEM | REPORT_RESOLVED、CAPSULE_UNLOCKED |

胶囊页请求 `GET /api/notifications?category=CAPSULE`，只返回当前用户的 `CAPSULE_UNLOCKED`。这类通知仍归在 `SYSTEM`，列表和未读数各计一次。胶囊到期通知的 `targetType` 为 `CAPSULE`，`targetId` 为印记 ID 字符串。

`REACTION` 显式保留 V2 演示数据的旧事件，不改写存量通知。其他业务的通知生产者由各自模块接入，本批只接入关注、好友申请、接受好友。

`GET /api/notifications/unread-count` 返回 `data:{"count":3}`。`PUT /api/notifications/read-all` 无请求体，返回 `data:{"updatedCount":3,"unreadCount":0}`。一键已读只更新操作开始读取时已提交且可见的本人未读通知，按这一固定集合分批更新，捕获后新到的通知保留未读。其他用户的列表、数量、已读状态始终不受影响。接口共享 `401/40101` 与 `403/40302` 认证约定。

#### 跨模块通知生产与提交事件

注入公开 `NotificationService`，调用 `send(NotificationCommand)`（REQUIRED 事务，加入调用方事务）。参数为 `userId`、可空 `actorId`、`NotificationType type`、可空 `targetType/targetId`、`content`。接收者必须是启用的 USER/ADMIN，否则 `404/40401`；actor 提供时必须为正整数且存在，否则 `400/40001`。禁止发送给自己（直接跳过、不写行、不发事件）。正文非空白且最多 300 个 Unicode 字符。目标两个字段须同时为空，或为白名单 `USER/FRIEND_REQUEST/POST/COMMENT/REPORT/CAPSULE` 加正整数 ID；引用是否存在及可见性由拥有该目标的业务模块在自身事务中校验，调用通知服务不代替业务授权。无效命令 `400/40001`。

```java
notifications.send(new NotificationCommand(postOwnerId, commenterId,
        NotificationType.COMMENT, "POST", postId, "有用户评论了你的印记"));
```

写入或已读变化在同一事务发布公开 record `NotificationChanged(long userId)`；消费推送必须用 `@TransactionalEventListener(phase=AFTER_COMMIT)`，事务回滚不推送。本模块没有聊天/WebSocket 依赖，也不会在提交前直接推送。WebSocket 推送监听器已交给有界异步执行器，调用公开 `unreadCount(userId)` 查询新计数；此方法使用 REQUIRES_NEW 只读事务，避免 AFTER_COMMIT 仍绑定原事务资源时读到旧快照。不要缓存事件发布时的未读数。

### 6. 「拾光助手」与管理后台扩展

请求参数、响应示例和权限见 [Week 2 API 契约](modules/week2-circle-admin-agent.md)。

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 发布文案润色与标签、心情和圈子建议 | POST | `/api/agent/polish` | 需登录 |
| 自然语言检索、故事集草稿与同频推荐 | POST | `/api/agent/chat` | 需登录 |
| 后台数据大屏 | GET | `/api/admin/dashboard` | 管理员 |
| 后台禁用 / 恢复启用用户 | PATCH | `/api/admin/users/{id}/status` | 管理员 |
| 后台印记筛选、下架、恢复上架与删除 | GET / PATCH / DELETE | `/api/admin/posts`、`/api/admin/posts/{id}/status`、`/api/admin/posts/{id}` | 管理员 |
| 后台评论查询与删除 | GET / DELETE | `/api/admin/comments`、`/api/admin/comments/{id}` | 管理员。列表项含 `imageUrls`，见 [后台评论查询](#后台评论查询) |
| 后台圈子查询与状态管理 | GET / PATCH | `/api/admin/circles`、`/api/admin/circles/{id}/status` | 管理员 |
| 后台话题查询、创建、编辑与状态管理 | GET / POST / PUT / PATCH | `/api/admin/topics`、`/api/admin/topics/{id}`、`/api/admin/topics/{id}/status` | 管理员 |
| [查询和处理全站举报](modules/week2-circle-admin-agent.md#举报与处理) | GET / PATCH | `/api/admin/reports`、`/api/admin/reports/{id}` | 管理员。评论举报列表项含 `imageUrls` |
| 后台敏感词库增删查 | GET / POST / DELETE | `/api/admin/sensitive-words`、`/api/admin/sensitive-words/{id}` | 管理员 |
| 后台审计日志查询 | GET | `/api/admin/audit-logs` | 管理员 |

## 单个接口记录模板

### 接口名称

- 状态：待设计 / 待开发 / 开发中 / 可联调 / 已验收
- 方法与路径：
- 权限：
- 请求参数：
- 请求示例：
- 成功响应：
- 错误码：
- 备注：

### 第二周检索、互动与校园社交接口

首页与搜索筛选、评分与回响、同频推荐、时光共振、双人时光线、校园搭子及私聊拉群的请求与响应示例见[陈昂雄模块联调手册](modules/week2-social-cax.md)。招募留言保存在 buddy_message 表。

### 第三周校园风物发现

点位列表与详情、共享风物墙、标记和取消「想去」的筛选参数、可见性及请求响应示例见[风物发现接口联调说明](modules/week3-scenery-cax.md)。

### 第三周集章、明信片与发帖联动

详细请求、响应、错误码和联调边界见[廖子豪 Week 3 接口说明](modules/week3-stamp-postcard-lzh.md)。

| 功能 | 方法 | 路径 | 权限 |
| --- | --- | --- | --- |
| 发布印记关联风物、首次集章 | POST | `/api/posts`（新增 `scenerySpotId`，保持 `data.id`） | 需登录 |
| 明信片保存与首次集章 | POST | `/api/scenery/postcards` | 需登录 |
| 本人明信片分页 | GET | `/api/scenery/postcards/mine?page=1&size=20` | 需登录，仅本人 |
| 后台明信片审核列表 | GET | `/api/admin/scenery/postcards?status=PENDING` | 管理员 |
| 后台明信片审核动作 | PATCH | `/api/admin/scenery/postcards/{id}/status` | 管理员 |

新保存的明信片状态为 `PENDING`，本人仍可在“我的明信片”中看到；公开风物墙只展示 `visibility=PUBLIC` 且 `status=APPROVED` 的明信片。管理员可将状态改为 `APPROVED` 或 `OFFLINE`，操作写入后台审计日志。`GET /api/admin/scenery/postcards` 支持 `status=PENDING/APPROVED/OFFLINE`、`page`、`pageSize`，返回 `{ items, total, page, pageSize }`。

本轮保留 `PUBLIC/PRIVATE` 记录可见性契约；图片 URL 的私密访问保护暂缓，不能据此声明私密图片已受保护。
