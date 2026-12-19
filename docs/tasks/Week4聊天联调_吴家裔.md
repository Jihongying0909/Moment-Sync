# 第四周聊天与消息同步

吴家裔 · 2026-12-19 · 基于 `develop@254c2d4`，本地分支 `test/week4-chat-sync-wjy`。本地回归已覆盖两名用户的实际 WebSocket 连接，云端和微信真机待验收。

## 本地验证记录

在本机回环地址启动 Spring Boot，测试账号 A（3001）、B（3002）由测试自动创建并建立好友关系。仅使用独立测试库。身份令牌、图片和消息正文不写入验收日志。

| 场景 | 核对结果 |
| --- | --- |
| A 发送后忽略回执，改走 HTTP 重试 | B 只收到一条，两个请求对应同一消息 ID，未读数为 1 |
| B 离线，A 连发两条相同的文字并关注 B | 历史分页无缺漏，摘要指向第二条。B 重连看到聊天未读 2、通知未读 1，读完聊天后通知仍为 1 |
| B 将通知全部标为已读并回复 A | 两项未读数均为 0，A 收到的消息 ID 与 B 的回执一致 |
| 同时重试、事务回滚、连接重建 | 同一标识并发只写一次，回滚后可重试。新连接复用旧序号仍可发送新消息 |
| 群聊移人、退群及重新加入 | 非成员无法读写，重新加入后不能借旧标识取回上一轮消息 |
| 图片、印记卡、校园明信片 | 校验图片可读性，按接收人权限预览印记。明信片编辑后重试仍返回首次寄出的快照 |

以下两行摘自独立 MySQL 8.0.44 环境中的 `ChatSyncIntegrationTest`。两项用例分别创建会话，消息 ID 随运行变化。

```text
20:14:08.107 chat-sync WS message=13 HTTP retry=13 unread=1
20:14:08.191 chat-sync A->B online=15 offline=[16,17] reconnect chat=2 notification=1 read=0/0 B->A=18
```

## 复测

从仓库根目录运行。默认使用 H2，MySQL 复测时按 [后端说明](../../backend/README.md) 为各测试组指定独立空库。聊天与 WebSocket 分别读取 `CHAT_TEST_DB_*` 和 `WS_TEST_DB_*`。不要指向团队库。

```sh
mvn -f backend/pom.xml -Dtest='Chat*Test,RelationshipNotificationIntegrationTest,AuthIntegrationTest,AccountIntegrationTest' test
mvn -f backend/pom.xml test
node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
```

- JDK 21.0.8、Maven 3.9.16。可切换的测试组使用 MySQL 8.0.44，固定使用 H2 的测试保留原配置。全新空库运行 `clean verify`，275 项通过，0 跳过，其中聊天 67 项。本次新增 9 项。
- 全量 MySQL 测试使用 `SPRING_DATASOURCE_HIKARI_MINIMUM_IDLE=0` 和 `-Dspring.test.context.cache.maxSize=8`，避免多个 Spring 测试上下文占满本地连接。复用旧测试库时，胶囊通知和风物大编号用例会与上次数据冲突。
- 在核对一致的临时源码副本上运行默认 H2 测试，261 项通过，14 项 MySQL 专项跳过。这 14 项在独立 MySQL 中均已通过。
- 小程序接入后，Node 24.4.1 运行小程序和管理后台测试，117 项通过。其中 [聊天同步测试](../../miniprogram/tests/week4-chat-sync.test.cjs) 新增 7 项，使用真实页面和通信模块，模拟微信网络、计时器与渲染。后端聊天专项在 H2 下复跑，56 项通过，11 项 MySQL 专项跳过。

## 小程序联调结果

**W4-WJY-01 · 发送超时后重试**。聊天室首次发送时生成 [clientMessageId](../api.md#聊天-http已实现)，超时重试或在 WebSocket 与 HTTP 之间切换时沿用原值。主动再发同一段文字会生成新标识。回执和实时推送先后到达时，第一条消息不会再覆盖第二条同文消息。

**W4-WJY-02 · 持续轮询时的消息正文**。聊天室复用通信层的 15 秒轮询，补拉当前会话的消息并通过 HTTP 上报已读。页面隐藏时暂停补拉，返回时补齐，恢复实时连接后停止轮询。本地已模拟多页消息、已读上报失败和请求延迟。

## 云端与真机验收

廖子豪确认服务健康检查通过、单实例部署及合法 WSS 域名，陈昂雄确认演示账号可用后再开始。当前实时推送和最近 8192 条发送标识均在单实例内存中。重启或淘汰后需先查历史，跨实例或重启后的去重需要持久化支持。反向代理需转发 `/ws/chat` 的升级请求。缺少连接地址、重连耗尽或连接数超限会进入轮询，轮询结果单独记录。

由两名体验成员使用不同网络，后端对照日志和数据库。每次记录版本、测试者、设备、网络、时间、消息 ID、结果及脱敏证据。

| 验收项 | 操作与预期 | 状态 |
| --- | --- | --- |
| 账号与好友 | 两人登录，修改资料、改密后重新登录，互看主页、关注并处理好友申请，核对通知和已读 | 待真机 |
| 实时收发 | A、B 互发文字和图片，核对双方消息 ID、会话摘要及未读数 | 待真机 |
| 断线与重试 | B 断网，A 连发两条，B 恢复网络后检查顺序及未读数。另测发送回执丢失后重试只出现一条 | 待真机 |
| 轮询 | 保持 B 在聊天室，临时禁用实时连接。A 发消息后，B 无需退出页面即可看到正文 | 待真机 |
| 群聊与卡片 | 邀请成员，分享印记和明信片并点开核对。移人、退群后检查历史及新消息权限 | 待真机 |
