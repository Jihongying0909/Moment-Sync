# Moment-Sync 第三周校园风物功能开发与前后端分工手册

> 功能主题：**校园风物集章册 × 实拍明信片工坊**

> 本文档为第三周（期末收官周）自包含开发手册：已包含 **20 处深大粤海/丽湖风物完整字典与 60 句本地寄语库**、**双校区手账底图坐标**、**完整 REST/WebSocket 接口契约**、**前后端职责与联调避坑指南**，配套 SQL 脚本见 `week3_scenery_migration_and_seed.sql`。开发人员可直接按本文档编码联调，无需额外检索资料。

## 1. 产品定位与视觉规范（全端统一）

### 1.1 原创命名与边界
* **核心命名**：总入口为 **「校园风物集章册」**，图片合成页为 **「实拍明信片工坊」**，打卡印记为 **「复古邮政日戳」**，AI 能力融入现有 **「拾光助手」**。
* **核心差异化闭环**：双校区手账底图点击地标图钉 → 进入 **地标共享风物墙**（同时查看 **我的打卡 / 校园同频图墙 / 大家公开的明信片廊**）→ 打卡发印记自动点亮日戳 → Canvas 2D 合成 3:4 实拍明信片 → 聊天室直接寄出 `POSTCARD` 卡片 → 拾光助手当季寻景 / 写寄语 / 一键发起同频约拍搭子。

### 1.2 手账视觉令牌（对齐 `miniprogram/app.wxss` 与 `admin-web/src/styles/main.css`）

| 用途 | 变量 / 类名 | 色值 | 使用场景 |
| :--- | :--- | :--- | :--- |
| 页面暖米纸底 | `--bg` | `#f7f3e8` | 所有页面背景、双校区手账地图底色 |
| 米白纸卡底 | `--paper` | `#fffdf6` | 风物卡片、明信片相框、图例卡 |
| 柔和纸底 | `--paper-soft` | `#f3eee1` | 次级标签底色、未点亮占位块 |
| 鼠尾草主色 | `--sage` / `--sage-ink` | `#dce7cf` / `#506346` | 主按钮、选中 Tab、地图绿地基调 |
| 主墨水 / 描边 | `--ink` / `--border` | `#302d28` / `#4d5146` | 标题正文、卡片 `2rpx solid #4d5146` 描边 |
| 硬边投影 | `--shadow` | `#d8decf` | 卡片硬投影 `5rpx 6rpx 0 #d8decf` |
| 荧光笔暖黄 | `--marker` | `#f2e4ad` | 当季标签、标题底色、地图地标标牌 |
| 暖陶砖红 | `--danger` | `#8c3b28` | 点亮态邮政日戳、红章、重要提示 |

## 2. 20 处深大精选风物完整字典（粤海 12 处 + 丽湖 8 处）

> 坐标 `mapX`、`mapY` 为对应 **3:4 竖版手账底图** 上的百分比位置（左上角为 `0, 0`，右下角为 `100, 100`），前端直接用 `left: {{item.mapX}}%; top: {{item.mapY}}%; transform: translate(-50%, -50%);` 渲染图钉即可。

### 2.1 粤海校区（12 处）

| 编号 | 点位名称 | 分类 | 赏期月份 | 日戳字 | 地图坐标 (X%, Y%) | 拍照机位与时令提示 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SZU-YH-01` | 文山湖荷影 | `FLORA` | `6, 7, 8` | 荷韵 | `41, 65` | 上文山湖亲水栈道低机位，上午 8–10 点拍荷叶露珠与倒影 |
| `SZU-YH-02` | 至月岭荔枝林 | `FLORA` | `3, 4, 6, 7` | 荔红 | `31, 38` | 西北片荔枝林小径逆光仰拍，6 月下旬可拍红荔挂枝 |
| `SZU-YH-03` | 杜鹃山落羽杉 | `FLORA` | `12, 1, 2` | 杉红 | `55, 64` | 12 月冬季限定焦糖红杉，傍晚 16:30 侧逆光最出片 |
| `SZU-YH-04` | 汇星楼三角梅 | `FLORA` | `11, 12, 1, 2, 3` | 梅瀑 | `45, 36` | 汇星楼与理工楼连廊台阶仰拍，冬季花瀑配白色建筑极清新 |
| `SZU-YH-05` | 异木棉大道 | `FLORA` | `10, 11, 12, 1` | 粉云 | `58, 49` | 校友广场至主干道林荫，晴天蓝底配粉色异木棉如云 |
| `SZU-YH-06` | 北门木棉 | `FLORA` | `2, 3, 4` | 木棉 | `39, 14` | 立功门与深南大道交界处仰拍红花，春日仪式感拉满 |
| `SZU-YH-07` | 汇元楼光影 | `ARCHITECTURE` | `1–12` | 汇元 | `45, 34` | 行政楼广场对称构图，晴天午后建筑几何阴影质感极强 |
| `SZU-YH-08` | 图书馆晨光 | `ARCHITECTURE` | `1–12` | 书声 | `72, 46` | 汇典楼/汇智楼外立面与落地窗，清晨或闭馆亮灯时最动人 |
| `SZU-YH-09` | 演会中心夜色 | `ARCHITECTURE` | `1–12` | 剧场 | `26, 46` | 演出散场后拍暖黄灯光与人群剪影，毕业季必打卡 |
| `SZU-YH-10` | 致艺楼跨路落日 | `ARCHITECTURE` | `1–12` | 落日 | `84, 58` | 南区天桥与致艺楼走廊，17:40–18:20 俯拍白石路车流晚霞 |
| `SZU-YH-11` | 田径运动场晚风 | `LIFESTYLE` | `1–12` | 晚风 | `64, 19` | 东北角红色跑道与看台，黄昏拍橘粉晚霞或夜跑打卡 |
| `SZU-YH-12` | 听山餐厅夜灯 | `LIFESTYLE` | `1–12` | 烟火 | `56, 75` | 晚自习后食堂暖灯与林荫，适合记录深大日常烟火气 |

### 2.2 丽湖校区（8 处）

| 编号 | 点位名称 | 分类 | 赏期月份 | 日戳字 | 地图坐标 (X%, Y%) | 拍照机位与时令提示 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SZU-LH-01` | 丽湖蓝花楹 | `FLORA` | `4, 5` | 蓝楹 | `44, 43` | 4 月底至 5 月初盛放，湖畔林荫路拍紫色花雨 |
| `SZU-LH-02` | 洗星湾睡莲 | `FLORA` | `5, 6, 7, 8` | 莲影 | `54, 49` | 中央水系亲水平台，上午拍睡莲舒展与微风涟漪 |
| `SZU-LH-03` | 黄金风铃木 | `FLORA` | `2, 3, 4` | 风铃 | `38, 63` | 春日明黄色花道，阴晴皆可拍出轻快春日手账感 |
| `SZU-LH-04` | 启明楼夕照 | `ARCHITECTURE` | `1–12` | 启明 | `68, 36` | 丽湖图书馆外廊与玻璃幕墙，傍晚捕捉金色反光 |
| `SZU-LH-05` | 四方楼连廊 | `ARCHITECTURE` | `1–12` | 连廊 | `78, 54` | 现代建筑连廊纵向透视，拍极简几何光影大片 |
| `SZU-LH-06` | 惟品门初见 | `ARCHITECTURE` | `1–12` | 惟品 | `24, 57` | 丽湖标志性校门，开学季与毕业季合影必选机位 |
| `SZU-LH-07` | 生态体育园步道 | `LIFESTYLE` | `1–12` | 山风 | `58, 17` | 北部山坡蜿蜒步道，清晨徒步或俯瞰全校绿意 |
| `SZU-LH-08` | 厚德广场暮色 | `LIFESTYLE` | `1–12` | 暮色 | `54, 78` | 南部广场开阔草坪，傍晚看天色渐暗与校园灯火 |

### 2.3 拾光助手本地兜底寄语库（20 处 × 3 句，已同步写入 `seed.sql`）

> 后端调用外部 LLM 生成寄语超时、未配置 `LLM_API_KEY` 或返回异常时，直接读取 `scenery_spot.fallback_quotes_json` 返回这 3 句，确保答辩演示不报错、不空屏。

* **文山湖荷影**：1. 文山湖的风一吹，夏天的暑气就散了一半。 / 2. 替你留住一朵文山湖清晨刚舒展的荷。 / 3. 湖面起风时，连备考的心情都慢了下来。
* **至月岭荔枝林**：1. 荔园的夏天，是从枝头第一颗微红开始的。 / 2. 穿过至月岭的树荫，把六月的甜寄给你。 / 3. 每一阵掠过荔枝林的风，都藏着深大的夏天。
* **杜鹃山落羽杉**：1. 十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。 / 2. 把这一抹焦糖色的暖阳，夹进你的岁末手账。 / 3. 落羽杉倒映在水里，像一封写给十二月的慢信。
* **汇星楼三角梅**：1. 汇星楼转角的三角梅，总在最忙的学期末热烈盛开。 / 2. 下课路过一片花瀑，顺手把好心情打包寄给你。 / 3. 冬天里的深大，连台阶都开满亮堂堂的花。
* **异木棉大道**：1. 抬头撞见满树粉云，原来深圳的秋天这么温柔。 / 2. 异木棉大道风起时，想和你一起慢慢走完这段路。 / 3. 把十一月最柔软的粉色天空，折成明信片送你。
* **北门木棉**：1. 北门木棉开红的时候，新学期的好运气也该到了。 / 2. 英雄花映着蓝天，愿你这一程热烈又坦荡。 / 3. 路过北门抬头看一眼红花，春天就在头顶。
* **汇元楼光影**：1. 下午四点的光落在汇元楼墙面，像给青春画了道金边。 / 2. 走过无数次的中轴线，每一次抬头都有新的光影。 / 3. 愿你在荔园的日子，像今日晴空一样明亮笃定。
* **图书馆晨光**：1. 清晨八点的图书馆阳光，照亮过我们最认真的模样。 / 2. 闭馆音乐响起前的晚风，是最踏实的陪伴。 / 3. 翻过一页书，也存下一段属于深大的安静时光。
* **演会中心夜色**：1. 散场后的晚风和掌声，是大学夜里最闪亮的记忆。 / 2. 灯光亮起时，我们都在同一片青春里热烈鼓掌。 / 3. 把演会中心那一晚的星光，寄给以后回看的我们。
* **致艺楼跨路落日**：1. 站在南区天桥看白石路车灯亮起，一天的疲惫都被晚霞接住了。 / 2. 课间偶遇的橘子海落日，忍不住想立刻分享给你。 / 3. 桥上是晚风，桥下是人间烟火，都是深大的日常。
* **田径运动场晚风**：1. 跑完最后两百米抬头看天，晚霞刚好奖励了所有坚持。 / 2. 操场的风最懂心事，吹过一圈就轻快了许多。 / 3. 下次黄昏，一起去田径场散步吹晚风吧。
* **听山餐厅夜灯**：1. 晚自习后的一盏食堂暖灯，是校园里最温柔的归处。 / 2. 冒着热气的晚餐和好友的笑声，抵过所有忙碌。 / 3. 记住这一刻的烟火气，以后回想起来一定很暖。
* **丽湖蓝花楹**：1. 五月的丽湖下了一场蓝紫色的花雨，真想拉你来看。 / 2. 蓝花楹开在风里，把整个初夏都染成了梦的颜色。 / 3. 约定明年五月，再去丽湖树下拍一张合影。
* **洗星湾睡莲**：1. 洗星湾的水面很静，一朵睡莲就撑起了一整个夏天。 / 2. 路过湖畔停步三分钟，把这份清凉和宁静寄给你。 / 3. 愿你的日常如洗星湾的水光，清澈且从容。
* **黄金风铃木**：1. 满树金黄撞进眼帘，丽湖的春天从来不让人失望。 / 2. 寄你一枝明媚的风铃木，愿这周一路晴朗。 / 3. 春风摇响花铃，所有期待都在悄悄发芽。
* **启明楼夕照**：1. 夕阳给启明楼镀上金边时，连赶 DDL 的傍晚都变温柔了。 / 2. 在丽湖图书馆看过的落日，是青春里最安静的勋章。 / 3. 把这片窗外金色晚霞，送给同样在努力的你。
* **四方楼连廊**：1. 光影穿过四方楼连廊，把平淡的周三切成了电影画面。 / 2. 走在清爽的建筑线条里，忽然觉得校园本身就是艺术馆。 / 3. 停在转角拍下这道光，愿你也常遇微小惊喜。
* **惟品门初见**：1. 从惟品门出发的每一天，都在写下新的丽湖故事。 / 2. 门口的风吹过四季，见证了我们的初见与成长。 / 3. 寄一张惟品门的晴天给你，欢迎常回来看看。
* **生态体育园步道**：1. 沿着北部山坡绿道走一圈，满眼青翠最能治愈焦虑。 / 2. 把山林清晨的草木香，装进这张手账明信片。 / 3. 偶有忙碌，也别忘了去山风里给自己放个假。
* **厚德广场暮色**：1. 傍晚坐在厚德广场看天色变蓝，时间仿佛在这里放慢了。 / 2. 草坪上有晚风和谈笑，这就是大学最舒服的时刻。 / 3. 愿我们永远保有一份在广场看日落的松弛感。

## 3. 完整前后端接口契约（REST + WebSocket）

> 统一返回结构沿用现有后端约定（`{ "code": 0, "message": "ok", "data": ... }`，如项目实际直接返回业务 JSON 则保持与 `docs/api.md` 一致）。所有需要登录态的接口均携带 `Authorization: Bearer <token>`。

### 3.1 风物集章册与共享风物墙接口

#### 1. 查询风物点位列表（支持地图与图鉴双视图）
* **接口**：`GET /api/scenery/spots`
* **Query 参数**：`campus`（`YUEHAI` / `LIHU`，不传为全部）、`month`（`1`–`12`，可选）、`category`（`FLORA` / `ARCHITECTURE` / `LIFESTYLE`，可选）、`inSeasonOnly`（`true`/`false`，可选）
* **返回示例**：
```json
{
  "totalCount": 20,
  "unlockedCount": 4,
  "items": [
    {
      "id": 3,
      "code": "SZU-YH-03",
      "name": "杜鹃山落羽杉",
      "campus": "YUEHAI",
      "locationHint": "杜鹃山湖畔栈道",
      "category": "FLORA",
      "bloomMonths": [12, 1, 2],
      "inSeason": true,
      "stampLabel": "杉红",
      "mapX": 55.0,
      "mapY": 64.0,
      "coverUrl": "/uploads/scenery/szu-yh-03.webp",
      "description": "十二月冬季限定焦糖红杉，倒映水面极具冬日氛围。",
      "photoTip": "傍晚 16:30 侧逆光最出片",
      "stamped": true,
      "stampedAt": "2026-12-05T17:10:00",
      "wished": false,
      "stampUserCount": 28,
      "wishUserCount": 14,
      "postcardCount": 9
    }
  ]
}
```

#### 2. 查询点位详情与共享风物墙（核心：看自己 + 看别人 + 看明信片）
* **点位详情**：`GET /api/scenery/spots/{spotId}`（返回单个点位完整字段 + `fallbackQuotes`）
* **点位共享内容流**：`GET /api/scenery/spots/{spotId}/feed?scope=mine|public|postcards&page=1&size=12`
  * `scope=mine`：当前登录用户在该点位发布的印记 + 生成的明信片（含私密）。
  * `scope=public`：该点位下其他用户及本人可见的实拍印记（**必须复用现有三级可见性守卫**，过滤掉他人 `PRIVATE` 与非好友的 `CONNECTIONS`）。
  * `scope=postcards`：该点位下 `visibility='PUBLIC'` 的明信片作品（以及本人私密明信片）。
* **返回示例**：
```json
{
  "scope": "public",
  "page": 1,
  "size": 12,
  "total": 18,
  "items": [
    {
      "itemType": "POST",
      "id": 1024,
      "authorId": 2,
      "authorName": "student_a",
      "authorAvatar": "/uploads/avatars/a.jpg",
      "coverUrl": "/uploads/posts/20261205_01.jpg",
      "caption": "杜鹃山的落羽杉真的红透了！",
      "likeCount": 15,
      "commentCount": 4,
      "createdAt": "2026-12-05T17:12:00"
    }
  ]
}
```
> 当 `scope=postcards` 时，`itemType` 为 `"POSTCARD"`，额外返回 `blessingText`、`templateCode`、`visibility`。

#### 3. 发印记自动点亮日戳（复用现有发帖接口）
* **接口**：`POST /api/posts`
* **请求新增可选字段**：`"scenerySpotId": 3`
* **行为**：插入 `post` 后，若 `scenerySpotId != null`，向 `scenery_stamp` 执行幂等插入（`INSERT IGNORE`）。若本次为首次点亮该点位，响应体附带 `"newlyUnlockedStamp": { "spotId": 3, "spotName": "杜鹃山落羽杉", "stampLabel": "杉红", "stampedAt": "2026-12-06T18:30:00" }`，前端据此弹出盖章庆祝动效。

#### 4. 实拍明信片保存与个人列表
* **保存明信片**：`POST /api/scenery/postcards`
  * 请求体：`{ "spotId": 3, "imageUrl": "/uploads/postcards/pc_001.jpg", "blessingText": "十二月的深圳没有雪，但杜鹃山的落羽杉替冬天红了。", "templateCode": "VERTICAL_STAMP_34", "visibility": "PUBLIC" }`
  * 行为：保存记录到 `scenery_postcard`，并同样触发 `scenery_stamp` 幂等点亮（做一张该地标明信片也能点亮集章！）。
* **我的明信片**：`GET /api/scenery/postcards/mine?page=1&size=20`

#### 5. 标记“想去”心愿与同频约拍匹配
* **标记/取消想去**：`POST /api/scenery/spots/{spotId}/wish`（Body 可选 `{ "targetMonth": 5 }`）、`DELETE /api/scenery/spots/{spotId}/wish`
* **返回**：`{ "wished": true, "wishUserCount": 15, "matchedUsers": [{ "userId": 3, "nickname": "student_b", "avatar": "...", "similarityScore": 86 }] }`，前端点击“发起约拍搭子”直接携带 `spotName` 和 `targetMonth` 跳 `modules/social/pages/buddy-editor/index`。

### 3.2 聊天室明信片卡片（`POSTCARD`）消息协议

前端与后端统一按以下结构收发：
* **发送接口**：复用现有聊天发送接口与 WebSocket 帧，设置 `messageType: "POSTCARD"`。
* **`content` JSON 字符串格式**：
```json
{
  "postcardId": 88,
  "spotId": 3,
  "spotName": "杜鹃山落羽杉",
  "campus": "YUEHAI",
  "imageUrl": "/uploads/postcards/pc_001.jpg",
  "blessingText": "把这一抹焦糖色的暖阳，夹进你的岁末手账。",
  "stampLabel": "杉红",
  "sentDate": "2026-12-06"
}
```
* **前端渲染规则**：在 `modules/chat/pages/room/index` 中，当 `msg.messageType === 'POSTCARD'` 时，渲染为带齿孔边框与红章角标的明信片气泡；点击后弹出全屏大图预览，并提供「保存相册」和「查看该风物墙」两个按钮。

### 3.3 拾光助手风物技能 & 管理后台接口

* **当季寻景推荐**：`POST /api/agent/scenery/season-recommend`，Body：`{ "campus": "YUEHAI", "month": 12, "question": "这个月深大哪里最出片？" }` → 返回推荐点位 ID 列表 + 手账风简短推荐语（LLM 异常自动按 `bloom_months_json` 匹配本地点位兜底）。
* **明信片寄语润色**：`POST /api/agent/scenery/blessing`，Body：`{ "spotId": 3, "draftText": "今天拍了红杉很好看" }` → 返回 `{ "suggestions": ["句1", "句2", "句3"], "source": "LLM|FALLBACK" }`（失败直接返回该点位 3 条本地兜底寄语）。
* **管理后台风物库 CRUD**：`GET /api/admin/scenery/spots`、`POST /api/admin/scenery/spots`、`PUT /api/admin/scenery/spots/{id}`、`DELETE /api/admin/scenery/spots/{id}`。
* **管理后台 AI 助手**：`GET /api/admin/agent/daily-brief`（返回当日发帖/举报/活跃风物摘要与运营建议）、`POST /api/admin/reports/{reportId}/ai-suggest`（返回风险等级 `LOW/MEDIUM/HIGH` 与建议处置动作）。

## 4. 前后端分工与开发避坑指南

### 4.1 前端职责（`miniprogram/` 与 `admin-web/`）

#### 小程序端

* 新建 `miniprogram/modules/scenery/pages/album/index`：集章册主页，支持地图/图鉴双视图、粤海/丽湖校区切换与 1–12 月筛选。
* 新建 `miniprogram/modules/scenery/pages/spot-detail/index`：共享风物墙，包含“我的打卡 / 同频图墙 / 明信片廊”3 个 Tab。
* 新建 `miniprogram/modules/scenery/pages/postcard/index`：3:4 实拍明信片工坊，优先完成一套稳定模板。
* 新建 `miniprogram/services/scenery.js`，并修改 `miniprogram/services/router.js`、`miniprogram/app.json` 接入页面和接口。
* 修改发帖页：增加关联风物点位、自动预选 `spotId`，并在首次点亮时展示盖章动效。
* 修改帖子详情页与聊天室：支持 `POSTCARD`、`POST_SHARE` 卡片渲染、预览、保存和转发。
* 修改时间线、拾光助手、同频广场及个人中心：补充集章册入口、风物快捷指令、当季约拍入口、收藏与明信片入口。
* 补齐群聊、好友主页和圈子成员管理相关页面，保证风物内容可以进入现有社交链路。

**`miniprogram/app.json` 分包注意事项**：4 个 TabBar 页面必须留在主包 `pages` 中，其他模块放入 `subPackages`。参考结构如下：
```json
{
  "pages": [
    "modules/post/pages/home/index",
    "modules/social/pages/hub/index",
    "modules/chat/pages/inbox/index",
    "pages/profile/index",
    "pages/login/index",
    "pages/register/index"
  ],
  "subPackages": [
    {
      "root": "modules/scenery",
      "pages": ["pages/album/index", "pages/spot-detail/index", "pages/postcard/index"]
    },
    {
      "root": "modules/memory",
      "pages": [
        "pages/timeline/index", "pages/stories/index", "pages/story-detail/index",
        "pages/story-editor/index", "pages/capsules/index", "pages/annual-report/index"
      ]
    },
    {
      "root": "modules/agent",
      "pages": ["pages/chat/index"]
    }
  ]
}
```
> **重要**：两张 3:4 校区底图与 20 枚邮票缩略图**不要塞进小程序本地 `assets/`**，统一放后端 `uploads/scenery/` 按需加载，彻底避免挤占主包。点位缩略图目标控制在 80KB 左右；地图保留可辨识细节并配置 HTTP 缓存，不要求强行压到 80KB。

**小程序 Canvas 2D 合成明信片避坑清单**：
  1. WXML 使用 `<canvas type="2d" id="postcardCanvas" style="width: 300px; height: 400px;" />`，JS 中通过 `wx.createSelectorQuery().select('#postcardCanvas').fields({ node: true, size: true })` 获取实例。
  2. 高清防模糊：取 `const dpr = wx.getWindowInfo().pixelRatio || 2`，设置 `canvas.width = 300 * dpr; canvas.height = 400 * dpr; ctx.scale(dpr, dpr)`。
  3. 远程图片必须先 `wx.getImageInfo` 或 `wx.downloadFile` 转本地临时路径，再用 `canvas.createImage()` 监听 `img.onload` 后再 `ctx.drawImage`。
  4. 寄语按实际像素宽度自动换行，最多渲染 3 行，避免文字超出边框。
  5. 导出与上传：用 `wx.canvasToTempFilePath({ canvas, fileType: 'jpg', quality: 0.9 })` 得到临时图后，先调现有媒体上传接口拿到 `imageUrl`，再调 `POST /api/scenery/postcards` 存档并支持 `wx.saveImageToPhotosAlbum` 保存相册。

#### Web 管理后台

* 新建 `admin-web/src/views/SceneryView.vue`：风物库表格与新增/编辑弹窗，支持校区、赏期、地图坐标、当季状态和封面预览。
* 新建 `admin-web/src/components/AgentAssistantDrawer.vue`：提供 AI 运营日报与安全建议入口。
* 修改路由、后台布局与举报治理页面：增加“校园风物库”菜单、“AI 助手”按钮和 AI 风险建议。
* 前端只通过 API 读取业务数据，不在代码中写入数据库密码、LLM Key 或管理员密码。

### 4.2 后端职责（`backend/src/main/java/com/momentsync/`）

* 执行并维护 `database/week3_scenery_migration_and_seed.sql`，建立点位、集章、明信片和相关索引；执行前先备份数据库。
* 新建 `scenery/` 业务模块，实现点位查询、共享风物墙、集章、明信片、想去心愿与同频匹配接口。
* 扩展 `post/`：发帖可关联 `scenerySpotId`，首次发布对应点位时幂等点亮印章，并返回 `newlyUnlockedStamp`。
* 扩展 `chat/` 与 `notification/`：支持 `POSTCARD` 消息和 `SCENERY_BLOOM` 花期提醒，WebSocket 按约定结构透传卡片数据。
* 扩展 `agent/`：实现当季寻景和明信片寄语；外部 LLM 请求设置 5 秒超时，失败后读取 `fallback_quotes_json` 降级。
* 扩展 `admin/`：实现风物库 CRUD、运营日报与举报 AI 建议接口，并保持现有管理员权限校验。
* 复用既有可见性、好友、收藏和圈子权限逻辑，避免风物墙绕过隐私控制。
* 将 `uploads/scenery/` 作为静态资源目录对外提供，配置正确的 MIME 类型、缓存策略和访问 URL。

### 4.3 前后端联调边界

| 联调项 | 前端负责 | 后端负责 |
| :--- | :--- | :--- |
| 风物列表与详情 | 筛选、地图图钉、加载态与空状态 | 数据查询、月份过滤、可见性控制 |
| 打卡集章 | 选择点位、发布、盖章动效 | 幂等写入印章并返回首次点亮信息 |
| 明信片 | Canvas 合成、预览、上传和发送 | 图片存档、明信片记录与卡片消息透传 |
| 同频约拍 | 展示人数、跳转搭子发布页 | 心愿写入、同频匹配与权限过滤 |
| 拾光助手 | 快捷指令、结果展示与错误提示 | LLM 调用、超时、兜底寄语与统一返回结构 |
| 管理后台 | 风物编辑、日报和风险建议交互 | 管理接口、权限校验、统计与 AI 建议 |

## 5. 封板验收与期末答辩 3 分钟压轴演示脚本

### 5.1 合并 `main` 前封板检查清单
1. 执行 `week3_scenery_migration_and_seed.sql`，确认 20 条深大风物数据与演示账号正常。
2. 核查未挂 PR 的旧分支（如 `feature/week2-post-jkn-api-confirm`）是否已全部合入 `develop`，无遗漏后提 PR 将 `develop` 合并回 `main` 并开启 `main` 分支保护。
3. 刷新 `README.md`、`docs/tasks.md`、`docs/bugs.md`（把 PR #21/#22 与第三周修复记录补入），并确认微信小程序体验版/真机预览包体积 < 2MB。

### 5.2 答辩 3 分钟高光演示动线（紧扣深大共鸣）
1. **打开手账地图**：进入「校园风物集章册」，展示粤海 & 丽湖双校区手账底图切换，点击 **「杜鹃山落羽杉（12 月当令）」** 图钉。
2. **展示共享风物墙**：切过「我的打卡」「同频图墙」「明信片廊」三个 Tab，展示不仅能回看自己拍的图，还能看到其他同学在同一地标留下的照片和明信片。
3. **发印记点亮日戳**：点击底部「打卡发印记」，上传实拍图发布，现场弹出 **“杉红”暖陶红邮政日戳点亮动效**，地图图钉同步变红。
4. **AI 制明信片 + 聊天寄出**：点击「制一张明信片」，点「拾光助手 · 写寄语」一键填入暖心文案，Canvas 合成 3:4 竖版手账明信片并**直接寄给好友**；切到聊天室点开明信片卡片全屏预览。
5. **同频约拍 + 后台治理收尾**：在丽湖地图点「丽湖蓝花楹」标记想去，展示同频人数并一键发起赏景搭子；切到 Web 管理后台展示 **ECharts 大屏 + 校园风物库管理 + AI 安全审核建议**，完成三端闭环展示。
