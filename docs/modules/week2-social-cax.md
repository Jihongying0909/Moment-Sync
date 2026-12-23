# 第二周联调手册 · 陈昂雄

以下路径以 /api 开头，使用登录接口返回的 Bearer Token。表中展示成功响应的 data 字段；完整响应为 `{"code":0,"message":"success","data":...}`。所有业务 ID 均以十进制字符串返回。分页参数默认为 page=1、pageSize=20，pageSize 最大为 50。

## 首页、搜索与印记卡片

| 请求示例 | 返回 |
| --- | --- |
| GET /api/posts?tab=following&pageSize=10 | 当前用户关注作者的可见印记，按发布时间倒序 |
| GET /api/posts/search?keyword=晚霞&tagId=2&eventFrom=2026-11-01&eventTo=2026-11-30&sort=rating | 同时满足条件的印记分页，按均分、评分人数、发布时间、ID 倒序 |
| GET /api/posts/2 | 单张卡片，含原有作者、标签、图片、评论数，以及 eventDate、circleId、ratingAvg、ratingCount、reactionCount |

列表返回 `{"items":[...],"total":1,"page":1,"pageSize":20}`。筛选字段包括 keyword、tagId、topicId（公开话题使用标签 ID）、mood、campusLocation、authorId、circleId、mediaType（IMAGE 或 VIDEO）、publishedFrom/To 和 eventFrom/To。日期格式为 yyyy-MM-dd，两端均包含。关键词中的百分号、下划线按字面匹配。tab 支持 latest、following、similar、hot、circle。同频流按作者同频度排序，热门流按评分人数、回响及收藏数、有效评论数之和排序，圈子流展示已加入且有效的圈子。

首页、搜索、详情、评论、互动和个人收藏共用 PostVisibility。已发布、已到开启时间的印记中，PUBLIC 对登录用户可见，CONNECTIONS 对作者、关注者和双向好友可见，PRIVATE 仅作者可见。无权访问、未解锁、删除或下架的印记在列表中隐藏，直接访问返回 HTTP 404、业务码 40401。

## 互动与通知

| 请求示例 | 成功响应 data |
| --- | --- |
| PUT /api/posts/2/rating，正文 `{"score":4}` | 更新后的印记卡片，含 ratingAvg、ratingCount |
| POST /api/posts/2/reactions，正文 `{"type":"WARM"}` | null |
| DELETE /api/posts/2/reactions?type=WARM | null |
| GET /api/memories/favorites?type=FAVORITE | 收藏的可见印记分页 |
| GET /api/memories/favorites?type=REACTIONS | 回响过的可见印记分页，同一印记仅出现一次 |
| POST /api/posts/2/comments，正文 `{"content":"一起去！","parentId":"2"}` | 评论对象，含 id、postId、parentId、author、content、createdAt |
| GET /api/posts/2/comments?page=1 | 评论分页，一级评论的 parentId 为空，二级评论指向同一印记的一级评论 |
| DELETE /api/comments/3 | null，本人删除后评论列表和评论数同步更新 |

评分接受 1–5 的整数。同一用户改分保留一条记录，在同一事务更新人数与均分。回响可选 RESONATE、WARM、FUNNY、CHEER，收藏使用 FAVORITE。个人列表也支持按单种回响筛选。重复提交相同评分或回响不会重复通知。评论通知给印记作者，回复通知给父评论作者，评分、回响及收藏通知给印记作者。通知与写操作一起提交，由 NotificationService 推送未读更新。

第四周更新：评论列表和写入响应都包含 `imageUrls`。有效回复附带父评论作者的字符串 `replyToUserId` 和当前昵称 `replyToName`，不依赖父评论是否在本页。一级评论或父评论已删除时两项为空。新评论和回复通知分别保留 `COMMENT`、`REPLY` 类型，跳转使用 `targetType=POST` 和所属印记的 `targetId`。读取详情时仍检查可见性。历史 `targetType=COMMENT` 的目标是评论 ID，不可直接作为印记 ID。

## 同频、共振与双人时光线

| 请求示例 | 成功响应 data |
| --- | --- |
| GET /api/social/similar-users | 用户分页。单项示例 `{"userId":"3","nickname":"小频","similarityPercent":40,"common":{"TAG":["摄影"],"CIRCLE":[],"LOCATION":[],"INTERACTION":[]}}` |
| GET /api/users/3/profile | 公开资料附带 similarityPercent 和 common |
| GET /api/social/resonances | 聚合列表。单项示例 `{"kind":"LOCATION","label":"图书馆","eventDay":"2026-11-26","postCount":3,"userCount":2}` |
| GET /api/social/resonances/posts?kind=LOCATION&label=图书馆&eventDay=2026-11-26 | 当前组内仍公开且已解锁的印记，按 ID 倒序，支持 page、pageSize。items 每项含字符串 id 和 title |
| GET /api/social/dual-timeline/3 | otherUser、similarityPercent、common、eventCount 及分页后的 events。事件含 id、type、actorId、postId、title、createdAt |

各维度以交集数量除以并集数量，空并集得零分。标签使用公开兴趣及公开印记标签，圈子使用有效圈子成员关系，地点取自公开印记，互动使用双方在公开印记上的有效评论与四种回响。四项分别占 40%、30%、20%、10%，最后四舍五入为整数百分比。共同互动返回双方互动过的公开印记 ID。同频推荐过滤本人、停用账号和无共同点的用户。

共振以事件日为准，旧印记回退到发布日期，同日同地点或同话题至少两条公开印记成组。双人时光线检查双向好友或互关关系，返回双方之间的关注、评论、回响和共同点，无关系返回 40301。

拾光助手可注入 PostRepository 调用 search，或注入 SimilarityService 调用 recommend。两个方法的 viewer 参数均应来自 CurrentUserProvider.requireUserId()。

## 校园搭子与聊天

| 请求示例 | 成功响应 data |
| --- | --- |
| POST /api/buddies，正文 `{"title":"图书馆自习","category":"STUDY","description":"三楼集合","campusLocation":"图书馆","activityTime":"2026-12-05 14:00","capacity":4}` | `{"id":"6"}` |
| GET /api/buddies?category=STUDY | 招募卡片分页，含发起人 userId、活动时间、人数上限、当前人数 |
| GET /api/buddies/6 | 招募详情，含 joined、signupCount、capacity。发起人可见报名者及其报名附言 signups |
| POST /api/buddies/6/signup，正文 `{"note":"准时到"}` | null。小程序也可请求 /signups，传 `{"message":"准时到"}` |
| POST /api/buddies/6/messages，正文 `{"content":"在哪里集合？"}` | null |
| GET /api/buddies/6/messages | 留言列表，含 id、userId、content、createdAt |
| POST /api/buddies/6/direct | 与发起人的 DIRECT 会话，含字符串 id |
| POST /api/buddies/6/group | `{"conversationId":"7"}` |

人数上限包含发起人，重复报名不占新名额。报名附言仅对发起人展示，招募留言对登录用户可见。私聊由 ChatConversations 校验好友关系。首次拉群由发起人调用，成员取当时已报名的用户，沿用聊天模块的好友限制；重复调用返回同一会话。后续邀请使用聊天成员接口。写入无效文本、无效评分、跨印记回复或超额报名返回 40001。

## 建库与回归

新库依次执行 database/schema.sql、database/seed.sql。第一周数据库先执行 database/migrate_v1_to_v2.sql，再执行上述两个脚本。已包含第二周账号和聊天结构的 V2 数据库，在项目库执行 database/migrate_week2_buddy_message.sql 即可增加独立招募留言表。

在 backend 目录运行 `mvn verify`。Week2SocialIntegrationTest 覆盖真实 JWT、组合检索、五栏信息流、可见性、评分与通知、回复归属、四项同频权重、共振、时光线、报名容量和聊天入口。默认使用 H2；设置 SOCIAL_TEST_DB_URL、SOCIAL_TEST_DB_USER、SOCIAL_TEST_DB_PASSWORD 可使用独立的 moment_week2_test_social_* MySQL 测试库。

2026-11-29 本地验收使用 Java 17。默认 H2 的 clean verify 执行 154 项并跳过 14 项 MySQL 专项测试；在独立 MySQL 26.7.0 实例中 verify 执行全部 168 项，零失败。使用真实 HTTP、JWT、现有小程序请求层和第二周社交客户端验证了五栏检索、社交查询、报名、留言、私聊与拉群、并发改分、收藏、回复删除，以及后台下架后检索、评论和收藏同步隐藏。V1 升级核对了旧账号、旧印记正文、旧评论及演示评分汇总。微信开发者工具的页面验收仍待团队联调。
