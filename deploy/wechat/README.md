# 微信联调

组员照常从 `develop` 拉代码、开分支、提 PR。直接打开 `miniprogram/` 仍然连本地后端。手机联调用群里的体验码，不需要数据库密码。

自动同步默认关闭。启用后，合入 `develop` 的后端、小程序、校园图片和部署文件改动会触发测试、编译小程序、更新上海云托管服务。新版本正常并接管全部流量后，CI 机器人 1 上传小程序开发版。没有提审或正式发布步骤。前后端一起更新，云托管部署会使用额度。数据库迁移仍需单独处理。

## 网页联调

用户网页版和管理后台各自部署静态文件，后端继续共用现有服务。先确认两个站点在浏览器中的实际来源。例如网页分别从 `https://web.example.org` 和 `https://admin.example.org:8443` 打开，云托管的环境变量应为以下值（按实际地址替换）。

```dotenv
CORS_ALLOWED_ORIGINS=https://web.example.org,https://admin.example.org:8443
```

- 每项只含协议、主机和非默认端口，不带路径、末尾斜杠或通配符。设置后会替换本地默认值，需要本地联调时追加对应来源。不要把后端的公网地址当作网页来源。
- Spring 从同一份列表读取 API 和 WebSocket 允许的来源。小程序聊天额外使用 `MOMENT_CHAT_CLOUD_ORIGIN`，由打包时的 `WX_ORIGIN` 注入。保留原值。修改云托管环境变量可能触发新版本或重启，联调期间先约好时间。
- 用户网页版使用当前站点的 `/api/`、`/uploads/`、`/ws/chat`。管理后台默认 `VITE_API_BASE_URL=/api`。两个站点都需要反向代理，Vite 开发代理不会随 dist 发布。管理后台若直连则在构建前把该变量设为后端公网 HTTPS 地址加 `/api`。
- 代理保留原路径、查询串、浏览器 Origin 和 Authorization。上游使用云托管公网域名设置 Host 和 TLS SNI。WebSocket 需要 HTTP/1.1 和 Upgrade、Connection 头。即使浏览器请求同源代理，上游仍会检查转发的 Origin。不要删除或伪造它。
- 普通登录用 `POST /api/auth/login`，管理登录用 `POST /api/admin/auth/login`。受保护的接口使用 `Authorization: Bearer <JWT>`，管理接口需要管理员角色。聊天连接 `wss://<网页主机>/ws/chat` 后首帧发送 `{"type":"AUTH","token":"<JWT>"}`，等 `AUTH_OK` 再发消息。网页无需 JWT 签名密钥、数据库账号或微信部署密钥。
- 保持 `UPLOAD_PUBLIC_BASE_URL` 不变。0.4.3 通过本地形式的图片引用识别云图片。网页仅在渲染图片或预览链接时，将返回的本地媒体地址转换为代理路径，保留 ticket。保存、发帖和发消息仍传原值。管理后台已接入 [mediaSrc](../../admin-web/src/api/media.js)，独立的用户网页分支可复用这一函数。
- 根路径返回 401 不能证明联调成功。先看 `GET /api/health`，再从网页验证登录、已登录个人资料、聊天首帧和两端互看图片。网页有新增字段时，先与现有后端和数据库核对版本，禁止直接重跑整个建库脚本。

## 自动同步的一次性设置

1. 仓库管理员在 Settings → Environments 创建 `wechat-develop`，部署分支只允许 `develop`。在该环境填下面的值。
2. 若微信限制上传 IP，使用已加入白名单、出口固定的临时 Linux runner，在仓库变量 `WECHAT_RUNNER` 填它的标签。默认 `ubuntu-latest` 的公网 IP 会变。不要把个人电脑挂到公开仓库接收任意任务。
3. 在 Settings → Secrets and variables → Actions → Variables 新增**仓库变量** `WECHAT_DEPLOY_ENABLED`，值为 `true`。下一次相关合并就会运行。若本次合并时没开，配置后可以在 `deploy/wechat/` 下补一次小改动来触发。改成 `false` 暂停后续同步。
4. 第一次成功后，在微信公众平台「版本管理」找到 CI 机器人 1 上传的 `0.5.运行序号`，选为体验版。下一次合并后对照 Actions 摘要和手机体验版版本号，确认是否跟随该机器人更新。若没有跟随，在后台重新选择。上传成功仅代表开发版已更新。

| 类型 | 名称 | 填什么 |
| --- | --- | --- |
| Secret | WX_CLOUD_KEY | 微信云托管 CLI 的云服务密钥 |
| Secret | WX_UPLOAD_KEY | 微信公众平台下载的小程序代码上传私钥，完整 PEM |
| Variable | WX_APP_ID | 小程序 AppID |
| Variable | WX_ENV_ID | 云托管环境 ID |
| Variable | WX_ORIGIN | 沿用小程序聊天握手的云网关来源 `https://<服务名>-<环境ID>-<账号ID>.ap-shanghai.run.wxcloudrun.com`，末尾不带斜杠或路径。不要换成网页联调用的 `*.sh.run.tcloudbase.com` 公网域名。 |
| Variable | WX_SERVICE | 可省略，默认 moment-sync |

部署前和新版本接管流量后，脚本检查实例范围为 0–1，访问方式为 `MINIAPP` 或 `MINIAPP + PUBLIC`，顺序不限。若期间公网开关变化，停止后续小程序上传，保留现场供核对。脚本不调整访问开关或实例范围，也不自动回滚。

数据库连接、JWT 等继续用云托管已有配置，不填到 GitHub。MySQL 保持外网关闭。图片分片在内存中拼接，完整图片保存到 MySQL 的 `moment_image_bytes` 表。最大实例数保持为 1。

上传失败时，先看 Actions 失败在哪一步。如果云端已经更新，修复上传配置后重跑最新任务即可，同一次运行会复用已上线的后端。需要恢复旧版时，分别在云托管回退服务、在微信后台重新选择可用版本或重新上传旧代码。

[云托管 CLI](https://www.npmjs.com/package/@wxcloud/cli) · [小程序 CI](https://github.com/wechat-miniprogram/miniprogram-ci-dist/blob/master/README.md)
