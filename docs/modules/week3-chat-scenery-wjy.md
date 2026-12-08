# 第三周 · 聊天明信片、花期提醒与后台风物库

后端负责人为吴家裔。第二周数据库先执行[风物建表与初始化脚本](../../database/week3_scenery_migration_and_seed.sql)，再执行[点位外键迁移](../../database/migrate_week3_scenery_references.sql)。已有第三周点位的库只执行外键迁移。新库直接使用 schema.sql 和 seed.sql。以下接口沿用 Bearer 登录令牌和 `{code,message,data}` 响应格式，所有 ID 都用字符串。

## 在聊天里寄明信片

先保存明信片，再把返回的明信片 ID 发到已有会话。私聊和群聊都用 `POST /api/chats/conversations/{id}/messages`。

```json
{"messageType":"POSTCARD","content":"{\"postcardId\":\"88\"}"}
```

通过 WebSocket 发送时，沿用登录后的 `SEND` 帧。

```json
{"type":"SEND","conversationId":"1","messageType":"POSTCARD","content":"{\"postcardId\":\"88\"}"}
```

服务端核对发送者是否拥有这张明信片，按库中记录填写图片、寄语和点位信息，并取上海时区的寄出日期。小程序可以传完整卡片，服务端只采用其中的 `postcardId`。成功时 HTTP 的 `data` 与 WebSocket 的 `ACK.data` 示例为

```json
{
  "id":"103","conversationId":"1","senderId":"2","messageType":"POSTCARD",
  "content":"{\"postcardId\":\"88\",\"spotId\":\"3\",\"spotName\":\"杜鹃山落羽杉\",\"campus\":\"YUEHAI\",\"imageUrl\":\"/api/files/images/photo.jpg\",\"blessingText\":\"一起去看红杉\",\"stampLabel\":\"杉红\",\"sentDate\":\"2026-12-08\"}",
  "refPostId":null,"postCard":null,"cardAvailable":false,"createdAt":"2026-12-08 14:30:00"
}
```

收件人从 `MESSAGE.data`、历史记录和会话列表的 `lastMessage` 读到同一份 `content`。按 `messageType` 选择展示方式。

- `POSTCARD` 解析 `content` 字符串，按寄出时的内容展示，点击后用 `spotId` 打开风物墙。
- `POST_CARD` 沿用印记分享流程，传 `refPostId`，按当前查看者权限读取 `postCard` 和 `cardAvailable`。

HTTP 请求和 WebSocket 消息的外层对象、`content` 内的明信片对象均不允许重复字段。缺少字符串 ID、JSON 格式错误、重复字段、内容超过 8192 个 UTF-16 代码单元或混用 `refPostId` 时，HTTP 返回 400/40001，已认证的 WebSocket 返回 `ERROR`（40001）。明信片不存在或属于其他人时统一返回 403/40301。

WebSocket 还会先检查整条消息的 UTF-8 大小，默认超过 16,384 字节即断开连接。发送端在 `content` 里只需传字符串类型的 `postcardId`。

## 花期提醒

用户标记“想去”后，后台每小时整点按上海时间扫描一次。指定了 `targetMonth` 就按该月份提醒，未指定则以发送前复核的点位赏期为准。可用 `app.scenery.bloom-cron` 调整执行时间。

每条心愿独立处理。标记已提醒和写入通知在同一个事务中完成，只有成功更新标记的任务才会发通知。单条发送失败会回滚，后续心愿照常处理，失败的心愿在下一轮仍符合条件时重试。

扫描只筛选候选心愿。实际领取时按库中最新的目标月份和赏期判断，已经取消或改到其他月份的心愿会跳过。扫描或等待行锁期间若跨月，任务会从头扫描新月份，撤销旧月份尚未发送的领取。已提醒的心愿不会自动按月重置。

在 `GET /api/notifications?category=SYSTEM` 的 `data.items` 中查收。点击通知时用 `targetId` 打开对应点位。

```json
{
  "id":"61","type":"SCENERY_BLOOM","category":"SYSTEM","actor":null,
  "targetType":"SCENERY_SPOT","targetId":"3","isRead":false,
  "content":"你想去的「杜鹃山落羽杉」到了计划观赏的月份。","createdAt":"2026-12-08 15:00:00"
}
```

## 管理后台风物库

仅管理员可访问。新建、编辑和删除成功后，系统在同一个事务中记录管理员、操作类型和点位 ID。

| 请求 | 参数与返回值 |
| --- | --- |
| `GET /api/admin/scenery/spots?keyword=花园&campus=LIHU&category=FLORA&page=1&pageSize=20` | 名称或编码包含关键词，校区和分类精确匹配。筛选项均可省略。默认第 1 页、每页 20 条，最多 50 条。按排序值和 ID 升序返回。 |
| `POST /api/admin/scenery/spots` | 提交下方表单，返回新建点位。 |
| `PUT /api/admin/scenery/spots/{id}` | 提交相同表单，可选字段省略时保留原值，返回修改后的点位。 |
| `DELETE /api/admin/scenery/spots/{id}` | 无请求体。成功时一并移除关联心愿，返回 `{"code":0,"message":"success","data":null}`。 |

新建和编辑的请求示例

```json
{
  "name":"湖畔花园","campus":"LIHU","category":"FLORA","bloomMonths":[3,4],
  "mapX":35.75,"mapY":50,"photoTip":"在桥上拍","coverUrl":"","status":"ACTIVE"
}
```

必填字段为名称、校区、分类、赏期数组和两个坐标。名称最多 64 字，校区取 `YUEHAI` 或 `LIHU`，分类取 `FLORA`、`ARCHITECTURE` 或 `LIFESTYLE`。赏期为互不重复的 1–12 月整数，空数组按全年保存。坐标为 0–100 的数字，最多两位小数。拍摄贴士最多 255 字，封面可留空或填写 `/uploads/scenery/` 下的 webp、jpg、jpeg、png 图片路径。

列表响应的 `data` 示例如下。新建和编辑直接返回 `items` 中的单个对象。

```json
{
  "items":[{
    "id":"21","code":"a1822d34b55d457e8c948e0c5e0e1234","name":"湖畔花园",
    "campus":"LIHU","category":"FLORA","bloomMonths":[3,4],"mapX":35.75,"mapY":50,
    "locationHint":"湖畔花园","stampLabel":"风物","coverUrl":"","description":"湖畔花园",
    "photoTip":"在桥上拍","featured":false,"sortOrder":0,
    "fallbackQuotes":["把今天的校园风景寄给你。","下次一起去看看吧。","愿这张明信片带给你好心情。"]
  }],
  "total":1,"page":1,"pageSize":20
}
```

新建时可指定唯一 `code`（最多 32 位字母、数字、下划线或短横线），省略则自动生成。可选字段有 `locationHint`（128 字）、`stampLabel`（16 字）、`description`（255 字）、`fallbackQuotes`（3 条，每条最多 160 字）、`featured`（布尔值）和 `sortOrder`（整数）。新建表单应清除上一次编辑带入的编码及其他扩展字段。

| HTTP / 业务码 | 原因 |
| --- | --- |
| 400 / 40001 | 字段或分页参数非法，含重复的查询参数、重复的 JSON 字段和超出范围或精度的原始坐标。状态可省略或填 `ACTIVE`，当前点位表不支持 `DISABLED`。 |
| 401 / 40101 | 登录失效或缺少令牌 |
| 403 / 40301 | 普通用户访问管理接口 |
| 404 / 40401 | 要修改或删除的点位不存在 |
| 409 / 40901 | 编码重复，或点位已有印章、明信片、印记引用 |

## 联调验收

| 对接人 | 操作 | 预期结果 |
| --- | --- | --- |
| 廖子豪、段晨鸣、郑凯柔 | 甲在工坊保存明信片，使用返回的 `postcard.id` 寄给乙。乙退出再进入会话。 | 乙看到图片和寄语，会话列表展示明信片摘要，点卡片能打开对应风物墙。换成乙冒用甲的 ID 寄送时返回 403。 |
| 陈昂雄、郑凯柔 | 标记“想去”，选当月，连续执行两轮提醒，再点击系统通知。 | 只有一条提醒，通过 `router.openScenerySpot(item.targetId)` 进入同一个点位。 |
| 吉虹颖 | 编辑一个已有点位，关掉弹窗，再新增点位并按名称查找。 | 新建表单只提交本次填写的字段，旧点位的 `id`、`code` 和扩展信息都应清除。第 21 个点位也能通过分页找到。 |
| 吉虹颖、周黎 | 对照现有表和后台页面，确认停用点位、审核明信片的状态及负责人。 | 当前四个接口覆盖点位增删改查。启停和审核需要另行确认数据库字段、权限和用户端可见性规则。 |

### 点位删除与并发写入

数据库以外键保护点位引用。已有明信片、印章或关联印记时，后台删除点位返回 409/40901，保留心愿记录。只有心愿时可以删除点位，相关心愿一并清理。

如果点位先被删除，之后保存明信片会被数据库拒绝。如果明信片先写入，删除会等待写入事务结束，明信片提交后点位仍然保留。两种顺序下都不会留下孤立明信片。

升级脚本会列出各表的孤立引用数量。如果历史数据或已有约束与规则冲突，先核对报错的表，处理后重新执行脚本即可。
