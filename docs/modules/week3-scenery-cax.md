# 第三周风物发现、风物墙与「想去」接口

小程序通过 `miniprogram/services/scenery.js` 调用这五个接口。请求均携带 `Authorization: Bearer <token>`。成功响应沿用 `{"code":0,"message":"success","data":...}`，下文示例展示 `data`。点位、印记、明信片和用户的 ID 均为字符串。

## 点位列表和详情

`GET /api/scenery/spots?campus=YUEHAI&category=FLORA&month=1` 查询粤海校区 1 月适合观赏的花木。列表支持四个可选参数。

| 参数 | 取值与含义 |
| --- | --- |
| `campus` | `YUEHAI`、`LIHU`，省略时查询两个校区 |
| `category` | `FLORA`、`ARCHITECTURE`、`LIFESTYLE` |
| `month` | 1 至 12，筛选赏期包含该月的点位 |
| `inSeasonOnly` | 默认 `false`。设为 `true` 时按指定月份筛选，省略月份时使用上海时区的当前月份 |

`totalCount` 和 `unlockedCount` 分别表示本次筛选内的点位数和本人已集章数。点位按 `sort_order`、ID 升序排列。以下示例节选列表项字段。

```json
{
  "totalCount": 3,
  "unlockedCount": 0,
  "items": [
    {"id":"3","name":"杜鹃山落羽杉","inSeason":true},
    {"id":"4","name":"汇星楼三角梅","inSeason":true},
    {"id":"5","name":"异木棉大道","inSeason":true}
  ]
}
```

`GET /api/scenery/spots/3` 返回单个点位，在列表项字段基础上增加 `fallbackQuotes`。其中 `stamped`、`stampedAt`、`wished` 取自当前账号，`postcardCount` 只统计该账号能在明信片墙看到的作品。

```json
{
  "id": "3", "code": "SZU-YH-03", "name": "杜鹃山落羽杉",
  "campus": "YUEHAI", "locationHint": "杜鹃山坡与湖畔", "category": "FLORA",
  "bloomMonths": [12,1,2], "inSeason": true, "stampLabel": "杉红",
  "mapX": 55, "mapY": 64, "coverUrl": "/uploads/scenery/szu-yh-03.webp",
  "description": "十二月冬季限定焦糖红杉，倒映在湖畔构成深大独有的冬日油画。",
  "photoTip": "12 月傍晚 16:30 侧逆光拍摄，红杉色彩最饱和通透。",
  "stamped": false, "stampedAt": null, "wished": false,
  "stampUserCount": 0, "wishUserCount": 1, "postcardCount": 1,
  "fallbackQuotes": [
    "十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。",
    "把这一抹焦糖色的暖阳，夹进你的岁末手账。",
    "落羽杉倒映在水里，像一封写给十二月的慢信。"
  ]
}
```

## 共享风物墙

`GET /api/scenery/spots/3/feed?scope=public&page=1&size=12`。默认读取 `public` 第一页，每页 12 条。`page` 取 1 至 100000，`size` 取 1 至 50。

| scope | 返回内容 |
| --- | --- |
| `public` | 本人可见的印记。本人可读私密印记，好友和关注作者的人按既有关系规则读取 `CONNECTIONS` |
| `postcards` | 公开明信片和本人的私密明信片。作品另带 `blessingText`、`templateCode` |
| `mine` | 自己的印记和明信片，按创建时间合并分页，包含私密内容 |

所有印记视图只展示已发布且已解锁的内容。时间相同时按 ID 降序，同一时间同一 ID 的印记排在明信片前。前端可用 `itemType` 和 `id` 一起标识一行。印记的 `coverUrl`、`likeCount`、`commentCount` 分别对应首图、非收藏回响数和已发布评论数。

```json
{
  "scope": "public", "page": 1, "size": 12, "total": 1,
  "items": [{
    "itemType": "POST", "id": "1", "authorId": "2", "authorName": "小光",
    "authorAvatar": null, "coverUrl": null, "caption": "图书馆学习记录",
    "likeCount": 1, "commentCount": 2, "createdAt": "2026-12-09T00:23:23",
    "visibility": "PUBLIC"
  }]
}
```

## 标记和取消「想去」

`POST /api/scenery/spots/3/wish` 接受可选 JSON 请求体 `{"targetMonth":5}`。请求体可省略，月份可留空。重复标记会更新目标月份并将 `notified` 重置为 0。响应中的匹配用户来自同样想去这个点位的其他活跃账号，按同频度百分比降序、用户 ID 升序取前十。共同公开数据为空时，同频度为 0。

```json
{"wished":true,"wishUserCount":2,"matchedUsers":[{"userId":"2","nickname":"小光","avatar":null,"similarityScore":0}]}
```

`DELETE /api/scenery/spots/3/wish` 无需请求体。重复取消后人数保持一致，响应包含取消后的计数和同点位候选人。

```json
{"wished":false,"wishUserCount":1,"matchedUsers":[{"userId":"2","nickname":"小光","avatar":null,"similarityScore":0}]}
```

## 错误与验证

未登录返回 HTTP 401。无效校区、分类、月份、视图或分页返回 HTTP 400。正整数 ID 对应的点位不存在时，详情、风物墙和两个心愿接口均返回 HTTP 404。

从仓库根目录运行 `mvn -f backend/pom.xml -Dtest=SceneryDiscoveryIntegrationTest test`。默认使用 H2。真实 MySQL 测试通过 `SCENERY_TEST_DB_URL`、`SCENERY_TEST_DB_USER`、`SCENERY_TEST_DB_PASSWORD` 指向独立的 `moment_week3_test_*` 数据库。
