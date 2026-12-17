# 拾光同频用户网页版

Vue 3 + Vite，直接调用现有 Spring Boot `/api` 与 `/ws/chat`，与小程序共用账号和 MySQL，不创建第二套数据库。

## 本地启动

```powershell
cd user-web
npm install
npm run dev
```

打开 `http://localhost:5174`。默认通过 Vite 代理访问 `http://localhost:8080`，先按 `backend/README.md` 启动后端。连接其他后端时在同一终端设置 `$env:API_PROXY_TARGET="https://后端域名"` 后再运行。数据库密码和 API Key 仅配置在后端。

```powershell
npm test
npm run build
```

生产构建生成 `dist/`，需将 `/api/`、`/uploads/`、`/ws/` 反向代理到同一后端；WebSocket 代理需启用 Upgrade，后端 CORS 和 WebSocket 来源白名单加入网页实际域名。公网网页不能调用微信专用 `wx.cloud.callContainer`，需要后端提供 HTTPS/WSS 访问入口。

## 当前实现与验证边界

已接入个人头像上传、昵称/简介/兴趣编辑、密码修改、关注/粉丝/好友与申请、通知；印记多媒体发布编辑、删除、筛选、分享、回应、评分及图文评论；群聊、圈子管理、搭子留言与拉群；故事集、胶囊、年度报告、AI 润色与故事草稿确认；双校区立体地图、风物墙、想去与明信片制作。界面采用暖米白、鼠尾草绿和纸张描边，包含窄屏适配。

图片评论为本次新增的双端能力。已有数据库先执行 `database/week4_comment_images.sql` 一次，再重启后端；全新数据库的 `schema.sql` 已包含该字段。小程序同步更新评论组件，最多 3 张图片，纯文字评论兼容旧请求。

功能接入与逐项实机验收是不同状态；详细入口和验证范围见 `docs/网页版功能对齐检查.md`。本地接口、模板测试和构建通过不等于异地两台手机全流程通过，后者仍须连接同一公网后端实测。

登录令牌仅保存在当前标签页 sessionStorage，关闭标签页后清除。聊天每五秒补拉历史，WebSocket 可用时接收推送触发刷新。生产部署前需要确认媒体权限、分页和消息已读行为，并完成双账号测试。
