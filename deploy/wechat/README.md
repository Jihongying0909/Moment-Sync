# 微信联调

组员照常从 `develop` 拉代码、开分支、提 PR。直接打开 `miniprogram/` 仍然连本地后端。手机联调用群里的体验码，不需要数据库密码。

自动同步默认关闭。启用后，合入 `develop` 的后端、小程序、校园图片和部署文件改动会触发测试、编译小程序、更新上海云托管服务。新版本正常并接管全部流量后，CI 机器人 1 上传小程序开发版。没有提审或正式发布步骤。前后端一起更新，云托管部署会使用额度。数据库迁移仍需单独处理。

## 一次性设置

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
| Variable | WX_ORIGIN | 现有服务的完整 HTTPS 默认域名，含 https://，末尾不带斜杠或路径 |
| Variable | WX_SERVICE | 可省略，默认 moment-sync |

数据库连接、JWT 等继续用云托管已有配置，不填到 GitHub。只适用于当前小程序专用、最多一个实例的服务。图片分片在内存中拼接，完整图片保存到 MySQL 的 `moment_image_bytes` 表。不要调高实例数。

上传失败时，先看 Actions 失败在哪一步。如果云端已经更新，修复上传配置后重跑最新任务即可，同一次运行会复用已上线的后端。需要恢复旧版时，分别在云托管回退服务、在微信后台重新选择可用版本或重新上传旧代码。

[云托管 CLI](https://www.npmjs.com/package/@wxcloud/cli) · [小程序 CI](https://github.com/wechat-miniprogram/miniprogram-ci-dist/blob/master/README.md)
