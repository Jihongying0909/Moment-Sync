# 第三周 · 江可妮前端交付说明（印记模块）

- 交付分支：`feature/week3-post-jkn`
- 基线：`origin/develop` `c40e013`（已合入 PR #27；初始分支点为 `d85e5e8`）
- 目标仓库：`Jihongying0909/Moment-Sync`
- 开发位置：`miniprogram/modules/post/`、`miniprogram/app.js`
- 对应任务：[Week3前端分工](../tasks/Week3前端分工.md) §2「江可妮 · 印记发布风物联动、首次盖章庆祝与检索/详情收尾」
- 后端对接：廖子豪（发帖关联风物与自动点亮）、陈昂雄（首页推荐流与高级检索）
- 前端依赖：段晨鸣（`services/scenery.js`、`services/router.js`、风物三大页）；聊天 `POST_CARD` 显示依赖郑凯柔 / 吴家裔

> **PR #27 对接状态（2026-12-09）**：后端契约以 [廖子豪接口文档](week3-stamp-postcard-lzh.md) 为准。已确认 `scenerySpotId` 贯穿草稿 / 校验 / payload / `normalizePost`，发布响应读 `newlyUnlockedStamp`（首次为对象、再次为显式 `null`）；编辑模式只读展示已关联点位，不允许改点位（后端会 400）。

## 1. 本周新增内容

1. **发布页风物打卡联动**：`publish/index.js` 支持从风物墙 / 明信片工坊通过 `onLoad(options)` 预填 `scenerySpotId`、`scenerySpotName`、`campusLocation`；新增粤海 / 丽湖校区切换与点位选择器（复用宿主 `services.scenery.listSpots()`）；发帖 payload 携带 `scenerySpotId`，草稿也保存该字段。
2. **首次点亮盖章庆祝弹窗**：发帖响应兼容 `newlyUnlockedStamp` / `newly_unlocked_stamp` / `newlyUnlockedSpot` / `newly_unlocked_spot`；首次点亮时展示盖章弹窗，提供「去制明信片」「查看集章册」两个跳转。
3. **详情页风物回链与转发**：关联风物时显示「🗺 校园风物 · XX」手账贴纸，点击走 `router.openScenerySpot(spotId)`；新增「转发到聊天」会话选择弹窗，按 `POST_CARD + refPostId` 发消息。
4. **图片选择器交互重做**：缩略图右上角 × 删除、长按拾起拖动换序、一次多选且最多 9 张、超限整批拒绝并提示「最多只能选9张」。
5. **首页展示优化**：`post-card` 新增 `coverImages`，封面取前 3 张、固定 `216×168rpx` 裁剪不拉伸（本次保持小图三张不变，未改大图）；meta 行补作者头像（有 `avatarUrl` 用圆图，无图用昵称首字兜底）；摘要限两行（`-webkit-line-clamp:2`）；footer 改为图标化互动数（`✦` 回响数 + `✎` 评论数）。共振接口失败或空数据时保留共振条并显示「今天还没有同频的印记哦」。

## 2. 对第一 / 二周已实现功能的修改（合入重点）

| 已实现功能（第一 / 二周） | 本次改动 | 兼容性处理 | 需要谁确认 |
| --- | --- | --- | --- |
| 第一周发布页基础发帖、单图上传；第二周多媒体发布、草稿箱、可见性 / 胶囊 / 润色 | 发布页新增风物点位预填、选择器、草稿字段与 `scenerySpotId` 请求字段 | 老草稿无新字段时按空串恢复；风物接口失败只报错不阻断发布；编辑模式保持原 `PUT` 流程 | 廖子豪（后端字段与首次点亮响应） |
| 第二周 `media-picker` 的 9 媒体上限、底部「移除 / 上移 / 下移」按钮 | 删除底部按钮，改为右上角 × 删除；排序只保留长按拖动；`chooseMedia` 改为一次多选 | 保留 `multi=false` 时 `{path,size}` 单图事件和 `multi=true` 的 `media` 数组；校验图片 10MB / 视频 50MB（已与后端 50MB、契约文档对齐）；已删 `moveUp/moveDown`，无兼容入口 | 江可妮自检 + UI 真机走查（交互变化） |
| 第一周首页印记卡片、第二周五栏流与共振条 | 封面由单图 / 首图改为 `coverImages` 前三张等宽展示；共振失败不再隐藏整条 | 取数优先级 `imageUrls → media → imageUrl`；最多 3 张，1/2 张不补齐不拉伸；共振条常驻 + 空态 | 陈昂雄（共振真实数据）、视觉走查 |
| 第一周详情页、第二周评分 / 回响 / 举报 / 编辑删除 | 新增风物手账贴纸与转发到聊天弹窗；举报弹窗逻辑未改 | 所有原互动字段与事件不变；`POST_CARD` 只存 `refPostId`，`content` 传空串（后端对此字段忽略并落空串） | 段晨鸣（风物路由）、郑凯柔 / 吴家裔（聊天卡片） |
| 第二周 `services/client.js`、`week2-model.js` 的适配层 | 新增 `listScenerySpots`、`listShareConversations`、`sharePostToConversation`、`openScenerySpot`、`unlockedStampFromResult` | 原 `listFeed / getPostV2 / uploadMedia / advancedSearch` 等降级链全部保留；新能力无宿主服务时回落空列表 / 空操作 | 合入时核对公共 `services/router.js`、`services/scenery.js` |

> 本次没有改动 `modules/search-comment/`。Week3 分工里的「首页同频推荐 / 圈子与多维检索终验」仍需与陈昂雄做真实数据联调，属于待办而非已交付代码。

### 联调修复（2026-12-09 晚）

- **风物点位选择器空列表**：`scenery.listSpots()` 归一化后返回 `{totalCount, unlockedCount, items}` 对象，`toSpotOptions()` 原来只认数组导致 picker `range` 为空、点击无可选项。已兼容对象 `items` 与旧数组入参。
- **picker 值错位**：`<picker>` 的 `value` 应是选项索引而非点位 ID。新增 `spotIndex` 状态，WXML 绑定索引，`onScenerySpotChange` 按索引取点位，回填 / 清空 / 切校区时同步。
- **视频大小上限对齐**：前端 `videoMb` 从 100 改为 50，与后端 `max-file-size: 50MB` 和契约文档一致，避免 50–100MB 视频前端放行、后端 413。
- 新增 3 条回归断言（对象结构解析、索引选择、50MB 上限），全量测试 **119/119 通过**。
- 已知待后端（廖子豪）改进：视频上传硬性校验文件扩展名 `.mp4` 与 `Content-Type: video/mp4`，微信 `wx.uploadFile` 临时文件常无后缀导致「仅支持 MP4 视频」，需后端按容器魔数识别；brand 白名单建议补 `hvc1/hev1`。前端不改此逻辑。

### 联调修复（2026-12-10）

- **发布成功提示遮挡盖章弹窗**：原生 `wx.showToast({icon:'success'})` 固定在屏幕中央、层级最高，会盖住居中的首次盖章弹窗且无法上移。已改为自定义顶部提示条 `.publish-success-toast`（固定 `top:120rpx`、`z-index:130`），上移到页面顶部、不遮挡居中盖章弹窗；1.8 秒自动消失，`onUnload` 清理定时器。两个弹窗现在可同时清晰呈现。
- 新增回归断言（发布成功走自定义顶部提示而非原生 toast、卸载清理定时器），并为纯逻辑测试的 VM 沙箱补 `setTimeout/clearTimeout`；全量测试 **121/121 通过**。
- **转发到聊天选择框改造**：会话列表按 `type` 分为「好友(DIRECT) / 圈子(GROUP)」两组，弹窗内改为两个分类标签 + `<picker>` 下拉框选择（原为平铺按钮列表），选中后点「发送」走 `POST_CARD + refPostId`；保留 `onPickConversation(id)` 兼容入口。无 `type` 的旧会话归入好友组。全量测试 **122/122 通过**。
- **可见范围选择错位**：`onVisibilityChange` 原把 picker 返回的选项索引（`'0'/'1'/'2'`）当可见性字符串传给 `week2.visibility()`，该函数只认 `PUBLIC/CONNECTIONS/PRIVATE`，索引一律回落 `PUBLIC`，导致选任何项都显示「所有人公开」。已改为按索引从 `visibilityOptions` 取 `value`。全量测试 **123/123 通过**。
- **日期范围限制**：事件发生日期 picker 加 `end=今天`（禁止未来），时光胶囊开启 picker 加 `start=明天`（禁止今天及过去）；`onEventDateChange`/`onUnlockAtChange` 加防绕过校验；模型层 `validateDraft` 对事件日期做「不晚于今天」校验（胶囊原有「晚于现在」校验）。全量测试 **124/124 通过**。
- **详情页隐藏可见范围**：详情页事实区不再展示「可见范围」一行（ visibility 仅发布时选择，不在详情暴露）。
- **回响按钮一直黄底且无法取消（根因）**：WXML 原用 `activeReactions.indexOf(item.value) !== -1` 判断点亮，但微信 WXML 模板不调用 JS 方法，`indexOf` 计算失败导致表达式恒为真，四个回响按钮全部常亮黄底且点击无效；收藏用布尔 `favorited` 判断所以正常。改为 JS 层 `withReactionActive()` 预计算 `reactions[].active`，模板只用 `item.active ? 'active' : ''`；加载与点击切换时同步该字段。样式上清除微信 `button::after` 默认边框，未点亮白底灰框、点亮黄底深框（与收藏一致的白底观感）。
- **选择弹框**：曾尝试用自定义 `tap-picker` 组件替换原生 picker 以支持点击选中，后按需求回退，全项目 15 处恢复原生 `<picker>` 滚轮交互（发布 5、详情 1、时光轴 2、明信片 1、搜索 4、搭子编辑器 2）。全量测试 **126/126 通过**。
- **取消胶囊对事件日期的强制依赖**：前端 `week2-model.js` 移除 `if (unlockAt && !eventDate)` 校验，后端 `PostService.java` 移除 `r.eventDate() == null` 约束（保留「开启时间须晚于现在」校验），契约文档 `week2-post-memory-lzh.md` 同步去掉「须填写 eventDate」。现在只填开启时间即可创建胶囊。
- **弹框选时间报「时间无效」**：根因是日期 picker 只返回 `YYYY-MM-DD`，而后端 `Inputs.time()` 正则要求 `yyyy-MM-dd HH:mm[:ss]`，纯日期 submissions 被拒。前端 `toPayload` 新增 `fullUnlockTime()`，提交前把纯日期补齐为 `YYYY-MM-DD 00:00:00`（`HH:mm` 补 `:00`，已是完整时间原样保留）。全量测试 **126/126 通过**。
- **首页印记卡片 A 方案收窄优化（2026-12-16）**：按选定方案只补三项——作者头像（无图用昵称首字兜底，JS 预计算 `avatarInitial`，模板不调用 JS 方法）、图标化互动数（`✦` 回响 + `✎` 评论，替换原「X 条评论」纯文字）、摘要限两行（`-webkit-line-clamp:2`）。**保持既有小图三张不变**（`deriveCovers` 取前三张、`216×168rpx` 固定尺寸），未改大图、未引入图标库。后端 `reactionCount` 原已返回但前端归一化漏接，在基础 `post-model.js` 的 `normalizePost` 补上。`post-card/index.js` 加头像兜底字符，样式写入组件局部 `index.wxss` 不影响全局。全量测试 **127/127 通过**。
- **选择框字体加大（2026-12-16）**：6 类 picker 显示框字体统一 24–28rpx → **34rpx**：发布页 / 详情页 `picker-value`、时光轴 `date-chip`、搜索页 `filter-value`、明信片 `spot-picker-name`、搭子编辑器 `picker .field-input`（页面级覆盖全局 `.field-input`，并放宽 height/line-height 至 96rpx 防截断）。**说明**：微信原生 `<picker>` 的弹出滚轮是系统组件，字体无法通过 WXSS 修改，本次加大的是页面显示选中值的框。事件日期 `end=今天`（禁未来）、胶囊 `start=明天`（禁今天及过去）的 picker 边界 + 事件处理 + 模型层三重校验经核实全部仍在，无需改动。全量测试 **128/128 通过**。

## 3. 接口与字段约定

| 能力 | 请求 / 调用 | 字段说明 |
| --- | --- | --- |
| 发帖关联风物 | `POST /api/posts` | 可选 `scenerySpotId`（BIGINT 字符串，空串表示不关联）；响应 `data.newlyUnlockedStamp` 首次为对象、再次为显式 `null`，兼容 `newlyUnlockedSpot` 旧命名；胶囊精简响应也含这两个字段。详情 / 列表返回 `scenerySpotId` 但不返回盖章事件 |
| 风物点位列表 | `services.scenery.listSpots({ campus })` → `GET /api/scenery/spots` | 优先复用宿主服务，失败回落空列表；校区 `YUEHAI` / `LIHU` |
| 会话列表 | `GET /api/chats/conversations?page=1&pageSize=30` | 取 `items`，会话 ID 字符串校验 |
| 转发印记 | `POST /api/chats/conversations/{id}/messages` | `{messageType:"POST_CARD", content:"", refPostId}`；后端 `validateContent` 对 `POST_CARD` 强制落空串，只保存 `refPostId` |
| 风物跳转 | `router.openScenerySpot(spotId)`、`router.openSceneryPostcard(query)`、`router.openSceneryAlbum()` | 跨分包统一走宿主 `getServices().router`，主包不直接 require 分包 |

## 4. 需要联调的事项

- **已就绪 · 廖子豪（PR #27 已合 `develop`）**：`scenerySpotId` 落库、幂等点亮 `scenery_stamp`、响应 `newlyUnlockedStamp` 均已在后端实现。前端需按文档验证：首次弹章、第二次不弹（显式 `null`）、未关联照常发布、编辑保留关联且改点位报 400。
- **必须 · 段晨鸣**：`services.scenery.listSpots()` 与 `router.openScenerySpot/Postcard/Album` 的真实返回；20 个点位数据校验（粤海 12 + 丽湖 8）、手绘封面 URL、风物墙跳转参数。
- **必须 · 陈昂雄**：首页「同频推荐 / 圈子」与 `GET /api/social/resonances` 真实数据；本次只改了共振空态与封面展示，不改五栏请求逻辑。
- **建议 · 郑凯柔 / 吴家裔**：详情页转发的 `POST_CARD` 在会话列表 / 聊天室的气泡渲染、权限校验（私密 / 关系可见印记应返回 403）。
- **验收口径**：首次点亮有两条路径——发印记（本分支）与制明信片（段晨鸣分支），弹窗样式与跳转需两条都走一遍；本分支只覆盖发印记路径。

## 5. 合并到 develop / main 的注意事项

1. 本分支初始基于 `d85e5e8`，2026-12-09 已 `merge origin/develop`（`c40e013`，含 PR #27），合并无冲突。后续提 PR 前仍先 `fetch origin`，有新提交就继续 `merge origin/develop`，不要强推。
2. 预期冲突点：`miniprogram/app.js`（宿主服务注入）、`modules/post/pages/publish|detail|home/*`、`components/media-picker/*`、`services/client.js`、`services/week2-model.js`。解决原则：保留双方新增能力，跨模块调用统一改走 `getServices().router / scenery`，不要回退到主包直连分包。
3. `miniprogram/project.config.json` 的改动是微信开发者工具写入的本地 appid 与格式化，不属于本次交付，**不要提交**。
4. 保留 Week1/Week2 兼容链：`multi=false` 单图事件、`score` 评分字段、`DELETE /posts/{id}/reactions?type=...`、二级评论顶层 `parentId` 均不可回退。
5. 继续遵守 Week3 红线：ID 全链路 BIGINT 字符串；`app.json` 禁止 `"style": "v2"`；禁止拷贝风物大图进小程序包；主包禁止直接 `require()` scenery / memory / agent 分包。
6. 合入前跑全量测试：
   ```bash
   node --test miniprogram/tests/*.test.cjs miniprogram/modules/post/tests/*.test.cjs miniprogram/modules/search-comment/tests/*.test.cjs admin-web/tests/*.test.js
   ```
   本次（合入 PR #27 后）实测 **100/100 通过**；其中印记模块 46/46。
7. 合入顺序：Week3 前端各分支 → 后端 Week3 接口就绪并联调 → `develop` → 最终封板再合 `main`，不要直接从本分支合 `main`。
