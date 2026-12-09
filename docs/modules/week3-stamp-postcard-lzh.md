# Week 3 集章、明信片与发帖联动（廖子豪）

基线：develop `57d4573`。接口可用于后端联调；微信真机主链路仍须与前端共同验收。

## 范围和暂缓项

本模块负责印记关联风物、首次集章、保存明信片、本人明信片分页。风物查询与共享墙由陈昂雄负责；聊天 POSTCARD、后台治理由吴家裔负责。明信片保存和个人列表由廖子豪与段晨鸣对接。

按本轮确认保留现有 `PUBLIC/PRIVATE` 契约，不改上传用途、媒体读取票据和聊天图片链路。**PRIVATE 当前控制明信片记录的发现范围，不代表图片 URL 已有私密访问保护。知道图片地址的人仍可能读取图片。图片私密方案、旧数据迁移和聊天授权留待后续决定，本轮不算已完成。** 共享墙须仅返回公开或本人明信片；本模块的 mine 接口永远只返回当前登录者的数据。

所有接口使用已有 Bearer 登录和 `{code,message,data}` 包装。所有业务 ID 传输为字符串，时间格式为 `yyyy-MM-dd HH:mm:ss`。

## 集章规则

- 首次成功创建带风物关联的印记或明信片，插入 `scenery_stamp`。同一用户、同一点位只保留一条。
- 首次返回 `newlyUnlockedStamp` 对象；已有章返回显式 `null`，不改首次来源或时间。
- 印记可以是纯文字、私密印记或未开启胶囊；本轮不增加 GPS、照片或公开可见性门槛。
- 印记/明信片与印章同一事务；任一步失败全部回滚。点位先锁定再写入，避免与遵守相同锁规则的后台删除并发失去关联。
- 编辑不补盖章；删除或下架印记不撤回已有印章。
- POST 重复提交可能生成多条内容，但只盖一次章；这不是内容保存的幂等接口。

首次印章对象：

```json
{"spotId":"1","spotName":"文山湖","stampLabel":"文山湖印","stampedAt":"2026-12-08 18:30:00"}
```

名称和印章标签以数据库当前值为准，以上仅为结构示例。

## POST /api/posts 扩展

请求在原有字段上增加可选 `scenerySpotId`：

```json
{"title":"校园留影","content":"今天的校园很美","scenerySpotId":"1","tagIds":["2"],"visibility":"PUBLIC"}
```

省略或 `null` 表示不关联；空字符串、数字类型、非正整数字符串返回 400，不存在点位返回 404。发帖响应保留原有扁平结构，`data.id` 不变，新增 `data.scenerySpotId` 和 `data.newlyUnlockedStamp`，不能改成 `data.post.id`。

```json
{"code":0,"message":"success","data":{"id":"101","title":"校园留影","content":"今天的校园很美","scenerySpotId":"1","newlyUnlockedStamp":{"spotId":"1","spotName":"文山湖","stampLabel":"文山湖印","stampedAt":"2026-12-08 18:30:00"}}}
```

示例省略既有作者、媒体、互动等字段，实际普通发布响应仍保留它们。未开启胶囊沿用精简响应，仅包含 `id/title/unlockAt/locked/scenerySpotId/newlyUnlockedStamp`，不提前返回正文或媒体。

详情及复用 `PostViews` 的列表返回 `scenerySpotId`；它们不返回首次集章事件。PUT 编辑时省略、null 或原点位 ID 均保留已有关联，不盖章；试图换点位或给旧印记新增点位返回 400，整个编辑不生效。

江可妮前端需将 `scenerySpotId` 贯穿草稿、校验、payload 和 normalizePost，并保留发布响应中的 `newlyUnlockedStamp`，供首次盖章提示和回链风物墙使用。

## POST /api/scenery/postcards

先调用现有 `POST /api/files/images` 上传 Canvas 合成图：form-data 的文件字段 `file`，沿用前端 `purpose=POSTCARD`。保存请求：

```json
{"spotId":"1","imageUrl":"http://localhost:8080/api/files/images/00000000-0000-0000-0000-000000000001.png","blessingText":"愿校园的风替你收藏今天","templateCode":"VERTICAL_STAMP_34","visibility":"PUBLIC"}
```

| 字段 | 约束 |
| --- | --- |
| spotId | 必填，现存点位的正整数 ID 字符串 |
| imageUrl | 必填，本站已登记、当前用户上传的 IMAGE 合成图；必须仍有实际文件 |
| blessingText | 可省略，默认空串；首尾去空白后最多 120 个 UTF-16 单元，与小程序 String.length 一致；沿用敏感词检查 |
| templateCode | 可省略，默认且仅接受 VERTICAL_STAMP_34 |
| visibility | 可省略，默认 PUBLIC；接受 PUBLIC / PRIVATE；图片私密限制见本文首节 |

不接受外站、未登记、他人、VIDEO 或印记/故事集已使用的图片；POST 受保护图片须重新上传合成图。只保存规范化源地址，不保存临时票据，也不把上传用途改为 POST。已归档明信片图片不可再复用于印记/故事集，避免后续用途转换导致原卡片图片不可读。

```json
{"code":0,"message":"success","data":{"postcard":{"id":"201","spotId":"1","spotName":"文山湖","campus":"YUEHAI","stampLabel":"文山湖印","imageUrl":"http://localhost:8080/api/files/images/00000000-0000-0000-0000-000000000001.png","blessingText":"愿校园的风替你收藏今天","templateCode":"VERTICAL_STAMP_34","visibility":"PUBLIC","createdAt":"2026-12-08 18:30:00"},"newlyUnlockedStamp":null}}
```

`newlyUnlockedStamp=null` 表示该用户已拥有此点位印章，首次保存则返回前述印章对象。

## GET /api/scenery/postcards/mine

`page=1&size=20`，默认值如示例。page 范围 1–100000，size 范围 1–50。只返回登录用户自己的 PUBLIC 和 PRIVATE 明信片，忽略客户端伪造的 userId；以 createdAt DESC、id DESC 稳定排序。响应 `items` 中每项与保存响应的 `postcard` 字段一致。

明信片保存后状态为 `PENDING`，本人始终可在 mine 中看到；公开风物墙只展示 `visibility=PUBLIC` 且 `status=APPROVED` 的明信片。管理员通过 `GET /api/admin/scenery/postcards` 查询待审核列表，并用 `PATCH /api/admin/scenery/postcards/{id}/status` 将状态改为 `APPROVED` 或 `OFFLINE`，动作写入 `admin_audit_log`。

升级已有数据库时执行 `database/migrate_week3_postcard_review.sql`；脚本会补 `status` 列和索引，并把历史明信片标记为 `APPROVED`，避免既有公开明信片从风物墙消失。

```json
{"code":0,"message":"success","data":{"items":[],"total":0,"page":1,"size":20}}
```

超出最后一页返回空 items，total 仍为本人记录总数。

## 常见错误

| HTTP / code | 情况 |
| --- | --- |
| 400 / 40001 | 参数、模板、可见性、长度、分页错误；更换风物；未登记、受保护或跨用途图片 |
| 401 / 40101 | 未登录、账号失效 |
| 403 / 40301 | 引用他人的图片或媒体类型不符 |
| 403 / 40303 | 沿用原有未开启胶囊访问限制 |
| 404 / 40401 | 点位或图片文件不存在 |
| 422 / 42201 | 寄语、印记标题或正文触发敏感词；前端展示 message |

## 对接与部署

- 段晨鸣：现有 scenery.js 的保存包装、page/size 和 POSTCARD 上传可沿用。若工坊已缓存 savedPostcard，修改可见性后须重新保存或清空旧缓存，避免 UI 与已保存记录不一致。
- 江可妮：完成上述发帖字段传递后，验证首次弹章、第二次不弹、未关联照常发布、编辑不清关联。
- 陈昂雄：读取本模块写入的 scenery_stamp / scenery_postcard / post.scenery_spot_id；共享墙的权限过滤仍由查询端承担。
- 吴家裔：聊天传已保存 postcardId，复用现有 POSTCARD 契约；本轮没有改聊天 JSON 或图片授权。后台删除应先锁同一 scenery_spot，再检查关联。
- 周黎：本模块只在 docs/api.md 增补索引，具体字段保存在本文件；没有修改共享 schema/seed 或公共接口结构。
- 基线 develop 已含 Week 3 表；旧库先按现有 Week 3 迁移说明升级。不要为本模块重复导入种子覆盖后台修改。PR #26 的外键迁移和管理员删除仍由其负责，本分支没有代为合并。

## 自动验证

`SceneryWriteIntegrationTest` 覆盖首次与重复集章、跨入口首次来源、无关联原行为、私密/胶囊、编辑保留与拒绝更换、图片归属和下载、分页隔离、敏感词、大 ID、注入失败回滚、并发发帖与明信片、首个写入者回滚后重新点亮。

默认使用独立 H2 内存库。可用 SCENERY_TEST_DB_URL 指定 `jdbc:mysql://127.0.0.1:13309/moment_week3_test_<唯一后缀>`，SCENERY_TEST_DB_USER 指定用户（密码为空，仅本地隔离测试）。测试会清理指定库的印章和明信片，严格限制库名前缀，禁止指向业务库。执行：`cd backend && mvn -Dtest=SceneryWriteIntegrationTest test`。完整回归：`mvn verify`。

2026-12-09 本地结果：后端 `mvn verify` 共 225 项测试，0 失败、0 错误、0 跳过。集章/明信片新增 15 项，以及印记、记忆馆/媒体、聊天、关系通知等可配置数据库的相关回归使用独立 MySQL 8.0.46 测试库，其余用例使用其原有 H2 配置；不是声称全部测试均在 MySQL 上运行。小程序既有 Node 测试 80 项全部通过。尚未进行微信真机和其他成员分支合并后的主链路验收。
