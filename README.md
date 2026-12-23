# iKuai 4.0.318 插件源

提供 31 款外部插件，适用于带插件管理的 **4.0.318 x86_64，ID 10001 和 10002**。升级前请备份配置和持久化数据。

[下载 IPK](https://baby666666.github.io/plugins_v4/) · [软件源索引](https://baby666666.github.io/plugins_v4/plugins.json) · [SHA-256](https://baby666666.github.io/plugins_v4/SHA256SUMS) · [版本与兼容性](docs/compatibility-4.0.318.md)

## 添加软件源

进入「插件管理 → 控制面板 → 软件源管理」，添加以下地址并启用。返回「插件市场」更新软件源。

```text
https://baby666666.github.io/plugins_v4
```

请填写根地址，插件管理器会自动补全文件路径。手动安装插件时，请从下载页选择适配设备架构的 IPK 或通用包。

## 用路由器安装 Docker

1. 在插件市场安装或更新 [Docker 安装助手 1.0.7](https://baby666666.github.io/plugins_v4/ipk/plugin-dockerentry-x86_64-v1.0.7-Build202612231140.ipk)，然后整页刷新管理界面。已经装好 Docker 容器 1.1.27 的设备只需更新助手。
2. 从插件列表打开助手，点「由路由器安装 Docker」。路由器直接下载、校验并安装容器包，手机无需上传。任务启动后可关闭网页，稍后重新打开助手查看进度。
3. 首次使用时，在 Docker「服务设置」里选择已挂载的普通存储分区并启用服务。已有容器请沿用原工作盘。

**安装失败后如何重试**　先按提示解决问题，点「刷新状态」确认上次任务已经结束，再点安装按钮。若路由器仍保存着完整的安装包，会重新核对大小和 SHA-256。校验通过就直接安装，文件缺失或损坏则重新下载。

**路由器无法联网时**　展开助手中默认收起的「手动离线安装」，下载 [Docker 容器 1.1.27](https://baby666666.github.io/plugins_v4/ipk/plugin-docker-x86_64-v1.1.27-Build202612221940.ipk)，再点「选择本地 IPK」。请在上传期间保持页面打开。更新或修复已有容器插件前，请先停止容器并关闭 Docker 服务。

详见[助手使用与恢复步骤](plugins/dockerentry/README.md)。

## 构建与核对

在仓库根目录使用 Python 3.11 构建全部架构，并核对解压后的包内容。

```sh
python3.11 build.py plugins build
python3.11 tests/verify.py build --lock tests/verified-contents.json
```

输出包含下载页、`plugins.json`、`img.tar.gz`、`ipk/` 和 `SHA256SUMS`。主分支的 [GitHub Pages 工作流](.github/workflows/build-and-deploy.yml)通过核验后部署软件源。保留的旧版安装包仍可通过原链接下载，软件源索引只列当前版本。
