# Week 3 前端分工（校园风物集章册 × 实拍明信片工坊 & 结课封板）

第三周围绕「**校园风物集章册 × 实拍明信片工坊**」（深大粤海 12 处 + 丽湖 8 处，共 20 处校园风物）与全端联调封板展开。整体需求与接口契约以 [第三周校园风物功能开发与前后端分工手册](../Moment-Sync第三周校园风物功能开发与前后端分工手册.md) 为准。

> **合入前提说明**：本轮前端底座与核心风物页在 PR `#23`（`feature/week3-scenery-kit-jhy`，含 20 张风物图、2 张双校区手绘底图与 `miniprogram/utils/sketchStamp.js`）基础上开发。待 PR `#23` 及本轮前端底座合入 `develop` 后，各前端成员统一从最新 `develop` 拉取并切个人 `feature/` 分支并行开发。

## 1. 段晨鸣 · V3 分包底座、风物服务层、校园风物三大页与 Agent 寻景技能（已完成编码与单测）

开发位置：`miniprogram/app.*`、`miniprogram/services/{scenery,router}.js`、`miniprogram/modules/scenery/`、`miniprogram/modules/agent/`、`miniprogram/pages/profile/`、`miniprogram/modules/memory/`、`miniprogram/modules/social/pages/buddy-editor/`。**后端对接：陈昂雄（风物/明信片/想去接口）与周黎（Agent 当季寻景与寄语接口）**。

- **V3 小程序分包架构与 2MB 体积护栏**：
  - 将 `modules/scenery`、`modules/memory`、`modules/agent` 拆为三个独立 `subPackages`；四个 TabBar 主页与 `post` / `search-comment` / `social` / `chat` 留在主包，彻底释放主包体积。
  - 主包 `app.js` 严格不再同步 `require()` 分包内部脚本；分包通过主包 `getServices()` 懒绑定公共服务；`modules/post/pages/publish/index.json` 增配 `"componentPlaceholder": { "polish-modal": "view" }` 满足微信跨分包自定义组件规范。
  - 严禁把 `backend/uploads/scenery/*` 下的底图与风景图复制到 `miniprogram/assets/`，前端按需通过后端静态资源路径 `/uploads/scenery/...` 懒加载。
- **风物数据服务层与路由扩展（`services/scenery.js`、`services/router.js`）**：
  - 统一封装全部 Week 3 风物接口：`GET /api/scenery/spots`、`GET /api/scenery/spots/{spotId}`、`GET /api/scenery/spots/{spotId}/feed`、`POST /api/scenery/postcards`、`GET /api/scenery/postcards/mine`、`POST/DELETE /api/scenery/spots/{spotId}/wish`、`POST /api/agent/scenery/season-recommend`、`POST /api/agent/scenery/blessing` 以及聊天 `POSTCARD` 消息投递。
  - 扩展路由 `SCENERY_ALBUM`、`SCENERY_SPOT_DETAIL`、`SCENERY_POSTCARD`，并升级 `openBuddyEditor(query)` 支持携带风物约拍参数。
- **校园风物三大核心页（`miniprogram/modules/scenery/`）**：
  - **风物集章册（`pages/album/`）**：粤海 / 丽湖双校区切换、3:4 手绘校园地图 `%` 百分比坐标图钉（区分已点亮红章 / 未点亮灰框 / 当季脉动提示）、2 列集章卡片网格、「我的明信片」画廊、分类 + 1–12 月份 +「仅看当季」组合筛选、集章进度条与底部浮窗速览卡。
  - **共享风物墙（`pages/spot-detail/`）**：展示风物封面、点亮印章、`photoTip` 拍摄贴士、「打卡发印记 / 制明信片 / 标记想去（含同样想去同学列表）/ 发起约拍搭子」四大动作，以及 `我的打卡 / 同频图墙 / 明信片廊` 三栏瀑布内容流。
  - **实拍明信片工坊（`pages/postcard/`）**：基于 `utils/sketchStamp.js` 的 3:4 Canvas 2D 合成工坊，支持上传/拍照实拍图、`手绘淡彩` 与 `原图留白` 两种风格即时重绘、`✨ 拾光助手 · 写寄语`（失败或离线自动回退点位 `fallbackQuotes`）、归档入册并弹出首次点亮盖章庆祝弹窗、保存到手机相册，以及直接选择好友/群聊投递 `POSTCARD` 类型明信片消息。
- **拾光助手风物技能与跨模块入口打通**：
  - `modules/agent/pages/chat/` 新增「当季寻景」快捷问法与 `POST /api/agent/scenery/season-recommend` 接入（后端未就绪时自动回退 `/agent/chat`），可渲染带封面、当季标签的深大风物推荐卡片并一键跳转「看风物墙」或「制明信片」。
  - 在 `pages/profile/` 挂载「🗺 校园风物集章册 × 实拍明信片」主入口横幅与「我的明信片」直达按钮（顺手修复原未闭合的 `<view class="settings-group">` 标签）；在 `modules/memory/pages/timeline/` 校园足迹视图增加风物集章册快捷入口；在 `modules/social/pages/buddy-editor/` 增加非破坏性 `onLoad(options)` 自动预填约拍标题、地点与分类。

## 2. 江可妮 · 印记发布风物联动、首次盖章庆祝与检索/详情收尾

开发位置：`miniprogram/modules/post/` 与 `miniprogram/modules/search-comment/`。**后端对接：廖子豪（发帖关联风物与自动点亮）与陈昂雄（首页推荐流与高级检索）**。

- **发布页风物打卡联动（`modules/post/pages/publish/`）**：
  - 接收 `onLoad(options)` 中的 `scenerySpotId`、`scenerySpotName`、`campusLocation` 自动预填风物点位与拍摄地点。
  - 新增「关联深大校园风物点」选择器（支持按粤海 / 丽湖切换并拉取 `services.scenery.listSpots()`），发帖请求 `POST /api/posts` 携带 `scenerySpotId`。
  - 处理发帖成功响应中的 `newlyUnlockedStamp` 字段：若首次点亮该风物，展示「🎉 恭喜点亮【XX】风物印章！」盖章动效弹窗，并提供「去制明信片」「查看集章册」快捷跳转。
- **印记详情页风物回链与互动收尾（`modules/post/pages/detail/`）**：
  - 印记关联了风物点位时，在元信息区展示可点击的「🗺 校园风物 · XX」手账贴纸，点击调用 `router.openScenerySpot(spotId)`。
  - 补齐详情页「发起举报」弹窗与「转发到聊天」联调验收；同步核查历史分支 `feature/week2-post-jkn-api-confirm` 是否有遗留改动需要合入。
- **首页五栏流与高级搜索终验**：配合陈昂雄完成首页 `同频推荐 / 圈子` 与多维检索接口的真实数据联调验收。

## 3. 郑凯柔 · 聊天室 `POSTCARD` 明信片气泡与好友/群聊/通知收尾

开发位置：`miniprogram/modules/chat/` 与 `miniprogram/pages/`。**后端对接：吴家裔**。

- **聊天室实拍明信片消息渲染（`modules/chat/pages/room/`）**：
  - 解析 `messageType === 'POSTCARD'` 的消息体（JSON 结构严格对齐手册 3.2 节：`{ postcardId, spotId, spotName, campus, imageUrl, blessingText, stampLabel, sentDate }`）。
  - 渲染手账纸卡风实拍明信片气泡（顶部风物邮戳与校区标签、3:4 明信片缩略图、寄语摘录、底部日期与「查看【XX】风物墙 →」链接）。
  - 支持点击图片全屏 `wx.previewImage`、长按/按钮保存明信片到相册、点击底部链接调用 `router.openScenerySpot(spotId)` 跳转到对应共享风物墙。
- **会话列表摘要与历史兼容（`modules/chat/pages/inbox/`）**：
  - 最新消息为 `POSTCARD` 时，会话列表摘要友好展示为 `[明信片] 「XX」校园实拍明信片`，避免直接展示原始 JSON 字符串。
- **社交与消息收尾联调**：配合吴家裔完成群聊拉群/邀人/移人/退群、他人主页进入「双人时光线」以及站内四类通知点击跳转全流程真机验收。

## 4. 吉虹颖 · Vue 3 管理后台风物治理 & AI 运营助手、圈主收尾与结课集成

开发位置：`admin-web/` 与 `miniprogram/modules/social/`。**后端对接：周黎（后台风物管理、管理端 Agent、话题与圈子）与陈昂雄（风物数据、同频与搭子）**。

- **Vue 3 管理后台 Week 3 新增页面（`admin-web/src/`）**：
  - 新增 `views/SceneryView.vue`：20 处校园风物点位列表与编辑（名称、校区、分类、当季月份、拍摄贴士、`mapX`/`mapY` 地图百分比坐标校验、启停状态）及用户上传明信片审核/下架。
  - 新增 `components/AgentAssistantDrawer.vue`：管理后台右侧「✨ 运营 AI 助手」抽屉，支持自然语言问数与举报审核页「AI 处理建议」按钮（对接周黎管理端 Agent 接口）。
  - 补齐 Week 2 后台遗留对接：话题创建/编辑/启停管理，以及印记管理列表的关系可见性与所属圈子筛选项。
- **同频广场与圈主能力收尾（`miniprogram/modules/social/`）**：
  - 补齐圈内印记置顶与移出、发起举报以及圈内举报查询与处理功能，完成校园搭子约拍（含风物墙一键跳转预填）与双人时光线全链路联调。
- **封板集成**：按序合入 PR `#23` → 前端 Week 3 各业务分支 → 后端接口联调验证 → 最终从 `develop` 合并 `main` 完成结课演示封板。

## 5. Week 3 开发与提测约定

1. **分包边界红线**：主包 `app.js` 与主包页面禁止直接 `require()` 三个分包（`modules/scenery`、`modules/memory`、`modules/agent`）内的 JS；跨模块导航统一走 `getServices().router`，跨模块数据调用统一走 `getServices().scenery` / `http`。
2. **禁止拷贝静态大图进小程序包**：所有风物封面与手绘校园底图均由后端 `/uploads/scenery/` 下发，严禁拷入 `miniprogram/assets/`，保持主包与单分包远低于微信 2MB 上限。
3. **继续禁止 `"style": "v2"`**：`miniprogram/app.json` 严禁写入 `"style": "v2"`。
4. **BIGINT 字符串安全**：所有 `spotId`、`postcardId`、`postId`、`conversationId`、`userId` 全链路保持字符串，禁止 `Number()` / `parseInt()`。
5. **提交 PR 前必跑全量前端自动化测试**：
   ```bash
   node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
   ```
