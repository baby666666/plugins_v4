# iKuai 4.0.318 插件源

提供 31 款外部插件，适用于带插件管理的 **4.0.318 x86_64，ID 10001 和 10002**。由 [baby666666/plugins 的 5f53c32 快照](https://github.com/baby666666/plugins/tree/5f53c32c5a3404d0e35cae6fdf97619b19afa6b6) 独立维护。导入时没有迁入旧历史中的预置证书私钥和固定管理口令。

[下载 IPK](https://baby666666.github.io/plugins_v4/) · [软件源索引](https://baby666666.github.io/plugins_v4/plugins.json) · [SHA-256](https://baby666666.github.io/plugins_v4/SHA256SUMS) · [逐项版本与限制](docs/compatibility-4.0.318.md) · [测试记录](docs/runtime-4.0.318.json)

## 4.0.318 界面更新

31 款插件统一了表单、按钮和提示样式。手机输入框在聚焦前就使用 16px 字号，保留手动缩放。窄屏下按内容调整列数和操作区。此批次上调插件包修订号，内置程序版本保持不变。[查看浏览器测试记录](docs/ui-4.0.318.json)。

已安装用户请刷新软件源，按需更新对应插件。没有更新按钮时，可从下载页获取同名插件的 IPK，在「插件市场 → 手动安装插件」中安装。请先备份配置与数据，按原插件的升级要求停用服务。完成后重新加载管理页。无需更新固件。

## 添加软件源

进入「插件管理 → 控制面板 → 软件源管理」，添加以下地址并启用。返回「插件市场」刷新软件源。

```text
https://baby666666.github.io/plugins_v4
```

请填写根地址，插件管理器会自行拼接文件路径。如果旧源与新源出现同名条目，可暂时停用旧源后刷新。手动安装时，请在下载页选择 x86_64 或通用包，进入「插件市场 → 手动安装插件」上传单个 IPK。

## 岚途分流 0.1.1 测试版

在「插件市场」刷新软件源，搜索 **岚途分流** 或 `lanroute`，也可以[下载 x86_64 安装包](https://baby666666.github.io/plugins_v4/ipk/plugin-lanroute-x86_64-v0.1.1-Build202612162030.ipk)。首次安装不会添加规则。可选择已有 WAN / VPN 线路或自有 SOCKS5 节点，节点仅转发来自 LAN 的 IPv4 TCP 连接。

建议先用一台非管理终端测试。节点密码在设备上以明文保存，卸载将移除插件配置和自建规则。详见[操作说明与源码](plugins/lanroute/)和[隔离虚拟机测试记录](docs/lanroute-4.0.318.json)。

## 通过应用市场安装 Docker

本地 Docker 无需绑定爱快云账号。请使用路由器管理员账号操作。以下入口适配 4.0.318 x86_64 的 10001、10002 菜单修订版，已有系统 Docker 时请继续使用原来的管理入口。

1. 将 [Docker 安装助手 1.0.2](https://baby666666.github.io/plugins_v4/ipk/plugin-dockerentry-x86_64-v1.0.2-Build202612162030.ipk) 下载到电脑或手机。在「插件管理 → 插件市场 → 手动安装插件」选择这个小包，覆盖旧助手并刷新管理页。无需重刷固件。
2. 回到「扩展服务 → 应用市场」，点击「Docker 插件」或在缺少 Docker 的提示中点「去插件安装」。在助手页选择「安装 Docker」。浏览器会下载并校验安装包。
3. 点「打开 Docker 插件 → 服务设置」，选择已挂载的普通存储分区并保存，打开 Docker 服务开关。
4. 服务就绪后点「返回应用市场」，再次选择需要安装的应用。第三方应用、云服务和私有镜像仍遵循各自的授权要求。

下载困难时，可将 [Docker 容器 1.1.26](https://baby666666.github.io/plugins_v4/ipk/plugin-docker-x86_64-v1.1.26-Build202612162030.ipk) 保存到手机或电脑，再在助手中点「选择本地 IPK」。已经安装 1.1.23、1.1.24 或 1.1.25 的用户请先备份并停止容器及 Docker 服务，再更新。详见[助手说明](plugins/dockerentry/)。

旧版插件市场在慢速安装时可能停在“插件安装中”。请勿重复提交。先在新版助手中刷新状态，确认是否已经安装完成。[查看这次安装测试](docs/docker-install-4.0.318.json)。

## 升级前请查看

- 新增 Docker 安装助手。原有 29 款中，17 款更换了主要程序，12 款保留现有程序、使用固件组件或由脚本提供功能。插件包版本与上游程序版本独立。VNT、VNTS 采用互通的 1.x 分支。
- 界面更新之前，前 30 款插件在两个版本的隔离虚拟机上均已检查安装、插件列表、管理页、只读状态、390 像素初始布局和卸载。没有覆盖实体设备、外部账号、真实业务流量或旧配置迁移。请先备份配置和持久化数据。ARM64、MIPSLE 仅做静态检查。
- Docker 需要普通存储分区，不能和系统原生 Docker 同时使用。AList 首次启动后请设置密码。FRPS、NPS、VNTS 新装需自行配置。
- [Ttyd 1.1.14](plugins/Ttyd/) 点「独立 Linux」可在浏览器运行临时脚本，无需输入系统密码。点「启动」可查看路由器状态。主机登录仍需路由器系统账号。[下载 IPK](https://baby666666.github.io/plugins_v4/ipk/plugin-Ttyd-x86_64-v1.1.14-Build202612162030.ipk)，支持手动覆盖 1.1.12。
- 扩展 API 仅走已登录的原生管理接口。Clash 保留定制 ShellCrash，取消未认证终端和改写系统账号的功能。

## 构建与发布

使用 Python 3.11，无第三方 Python 依赖。下列命令构建全量 62 个 IPK，并核对每个包解压后的完整内容。

```sh
python3.11 build.py plugins build
python3.11 tests/verify.py build --lock tests/verified-contents.json
```

仅生成 x86_64 和通用包时使用单独的输出目录。

```sh
python3.11 build.py plugins build-x64 --arch x86_64
python3.11 tests/verify.py build-x64 --arch x86_64
```

运行 `python3.11 tests/docker_install.py` 可以用临时目录和模拟组件检查 Docker 安装、损坏包、空间不足和目录冲突。此测试需要 Bash 和 sha256sum。

管理页样式位于 `ui/`。使用 Python 3.11、Node.js、Playwright 和本机 4.0.318 的 www 静态资源，可以在仓库根目录对安装包里的管理页面进行离线检查。接口响应使用示例数据。浏览器引擎和截图目录可按需选择。

```sh
IK_WEB_ROOT=/path/to/www node tests/plugin_ui.cjs build
IK_WEB_ROOT=/path/to/www IK_UI_BROWSER=webkit IK_UI_TOUCH=1 IK_UI_WIDTHS=320,390,844 node tests/plugin_ui.cjs build
```

如果已安装 Playwright 和 Chromium，也可以运行 `node tests/dockerentry.cjs build` 离线检查助手的安装、冲突提示、文件校验和手机布局。

输出包含下载页、`plugins.json`、`img.tar.gz`、`ipk/` 和 `SHA256SUMS`。默认批次号固定，便于复核。单独更新时修改该插件 `metadata.json` 中的版本号及 12 位 `build`，重建全部架构。未指定的插件沿用 `build.py` 的默认批次。`--build` 或 `IK_BUILD` 可覆盖全量批次。完成测试后运行 `python3.11 tests/verify.py build --record tests/verified-contents.json`，连同更新后的测试记录提交。主分支的构建工作流会在包内容核验通过后部署到 GitHub Pages。
