# iKuai 4.0.318 插件源

提供 29 款外部插件，适用于带插件管理的 **4.0.318 x86_64，ID 10001 和 10002**。由 [baby666666/plugins 的 5f53c32 快照](https://github.com/baby666666/plugins/tree/5f53c32c5a3404d0e35cae6fdf97619b19afa6b6) 独立维护。导入时没有迁入旧历史中的预置证书私钥和固定管理口令。

[下载 IPK](https://baby666666.github.io/plugins_v4/) · [软件源索引](https://baby666666.github.io/plugins_v4/plugins.json) · [SHA-256](https://baby666666.github.io/plugins_v4/SHA256SUMS) · [逐项版本与限制](docs/compatibility-4.0.318.md) · [测试记录](docs/runtime-4.0.318.json)

## 添加软件源

进入「插件管理 → 控制面板 → 软件源管理」，添加以下地址并启用。返回「插件市场」刷新软件源。

```text
https://baby666666.github.io/plugins_v4
```

请填写根地址，插件管理器会自行拼接文件路径。如果旧源与新源出现同名条目，可暂时停用旧源后刷新。手动安装时，请在下载页选择 x86_64 或通用包，进入「插件市场 → 手动安装插件」上传单个 IPK。

## 升级前请查看

- 17 款更换了主要程序，另外 12 款保留现有程序、使用固件组件或由脚本提供功能。插件包版本与上游程序版本独立。VNT、VNTS 采用互通的 1.x 分支。
- 两版均已在隔离虚拟机上检查安装、插件列表、管理页、只读状态、390 像素初始布局和卸载。没有覆盖实体设备、外部账号、真实业务流量或旧配置迁移。请先备份配置和持久化数据。ARM64、MIPSLE 仅做静态检查。
- Docker 需手动离线安装并分配独立磁盘，不可和系统原生 Docker 同时使用。AList 首次启动后请设置密码。FRPS、NPS、VNTS 新装需自行配置。
- [Ttyd 1.1.12](plugins/Ttyd/) 提供本机 Shell。远程 SSH 可以保持关闭。请使用受信任的 HTTPS 管理页和已有的 Linux 系统账号。[下载单独 IPK](https://baby666666.github.io/plugins_v4/ipk/plugin-Ttyd-x86_64-v1.1.12-Build202612161430.ipk) 可手动覆盖旧版。
- 扩展 API 仅走已登录的原生管理接口。Clash 保留定制 ShellCrash，取消未认证终端和改写系统账号的功能。

## 构建与发布

使用 Python 3.11，无第三方 Python 依赖。下列命令构建全量 60 个 IPK，并核对每个包解压后的完整内容。

```sh
python3.11 build.py plugins build
python3.11 tests/verify.py build --lock tests/verified-contents.json
```

仅生成 x86_64 和通用包时使用单独的输出目录。

```sh
python3.11 build.py plugins build-x64 --arch x86_64
python3.11 tests/verify.py build-x64 --arch x86_64
```

输出包含下载页、`plugins.json`、`img.tar.gz`、`ipk/` 和 `SHA256SUMS`。默认批次号固定，便于复核。更新时修改插件元数据和 `build.py` 中的默认构建号，重建全部架构。完成测试后运行 `python3.11 tests/verify.py build --record tests/verified-contents.json`，连同更新后的测试记录提交。主分支的构建工作流会在包内容核验通过后部署到 GitHub Pages。
