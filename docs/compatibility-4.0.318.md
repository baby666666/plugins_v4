# 4.0.318 插件版本和测试范围

基线为 [baby666666/plugins 的 5f53c32](https://github.com/baby666666/plugins/commit/5f53c32c5a3404d0e35cae6fdf97619b19afa6b6)。本次独立构建于 2026-12-16。仓库保留原有插件标识以便管理器识别。插件版本与上游程序版本分别列出。

新增 Docker 安装助手和岚途分流，现有 31 款。原 29 款中有 17 款更换了主要程序，12 款保留原程序、沿用设备组件或使用脚本。仅对可核验且适配现有接口的程序升级。其他固件的[内置插件索引](https://github.com/iKuaiPatch/plugin_reverse/blob/main/plugins/plugins.json)包含不同架构和接口的同名组件，未作为本外部软件源的升级包。

|插件|原插件版本 → 当前|程序版本或来源|本次处理和使用限制|
|---|---|---|---|
|[Ttyd](../plugins/Ttyd)|1.1.9 → 1.1.14|[ttyd 1.7.7](https://github.com/tsl0922/ttyd/releases/tag/1.7.7) 与 [v86](../plugins/Ttyd/source/v86/)|浏览器内的 Linux 可直接打开，不连接宿主系统。临时文件随结束或离开页面清空。主机登录需系统账号和受信任的 HTTPS，远程 SSH 可关闭。[复测明细](ttyd-4.0.318.json)|
|[adguard](../plugins/adguard)|2.0.2 → 2.0.4|更新至 [AdGuardHome v1.0.2](https://github.com/AdguardTeam/AdGuardHome/releases/tag/v1.0.2)|沿用自定义配置。首次使用请设置独立管理密码，未测实际 DNS 流量。|
|[alist](../plugins/alist)|2.0.0 → 2.0.2|更新至 [alist v3.69.0](https://github.com/AlistGo/alist/releases/tag/v3.69.0)|三架构使用 musl 包。首次启动后设置密码。已有密码不重置。|
|[clash](../plugins/clash)|2.1.1 → 2.1.3|更新至 [mihomo v1.19.35](https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.35)|保留适配爱快的 ShellCrash 1.9.2beta3，1.9.4 的目录和接口不同。移除免认证终端和修改系统账号的模式。|
|[ddnstod](../plugins/ddnsgo)|2.0.0 → 2.0.2|更新至 [DDNSTO 4.2.9](https://fw.koolcenter.com/binary/ddnsto/linux-binary/ddnsto-standard-4.2.9.tar.gz)|目录名为 ddnsgo。保留原独立 WebDAV 辅助程序，修正安装路径。未绑定账号。|
|[docker](../plugins/docker)|1.1.22 → 1.1.26|[Docker Engine 29.10.2](https://download.docker.com/linux/static/stable/x86_64/) 和 [Compose 5.8.1](https://github.com/docker/compose/releases/tag/v5.8.1)|支持应用市场检查和本地安装。需要普通存储分区，不能与原生 Docker 共用。|
|[dockerentry](../plugins/dockerentry)|新增 1.0.2|本仓库提供，文件校验使用 [js-sha256 0.11.1](https://www.npmjs.com/package/js-sha256/v/0.11.1)|适配 x86_64 的 4.0.318 双版菜单修订版，安装一次后刷新管理页。|
|[frpc](../plugins/frpc)|1.2.0 → 1.2.2|更新至 [0.72.1](https://github.com/fatedier/frp/releases/tag/v0.72.1)|保留 INI 兼容模式。更新前请备份配置。|
|[frps](../plugins/frps)|1.2.0 → 1.2.2|更新至 [0.72.1](https://github.com/fatedier/frp/releases/tag/v0.72.1)|新装需上传自己的配置。取消通用管理口令和回显，启停保留已有配置。|
|[gecoos](../plugins/gecoos)|2.0.1 → 2.0.3|集客 AC V2.2 · 202509121818|未找到可确认更高版本的厂商 Linux 独立包。未接入真实 AP。|
|[lanroute](../plugins/lanroute)|新增 0.1.1|本仓库提供，[Go 源码](../plugins/lanroute/source/)|x86_64 测试版。原生 WAN / VPN 规则及自有 SOCKS5 节点分流。节点限定 LAN IPv4 TCP，未测试公网出口。[测试记录](lanroute-4.0.318.json)|
|[linkease](../plugins/linkease)|1.1.9 → 1.1.11|更新至 [LinuxStorage 1.7.5](https://fw.koolcenter.com/binary/LinkEase/LinuxStorage/)|修正程序与数据目录。图像和媒体辅助程序与原版相同。未绑定账号。|
|[lucky](../plugins/lucky)|2.0.0 → 2.0.2|更新至 [lucky v3.5.0](https://github.com/gdy666/lucky/releases/tag/v3.5.0)|采用标准版。首次使用请更换默认密码，跨大版本先导出配置。|
|[msd_lite](../plugins/mds)|2.0.0 → 2.0.2|[msd_lite 1.11.0](https://github.com/rozhuk-im/msd_lite)|核对现有程序版本，修复手机端输入框及开关挤压。未测 IPTV 流量。|
|[npc](../plugins/npc)|1.1.9 → 1.2.2|更新至 [0.26.41](https://github.com/yisier/nps/releases/tag/v0.26.41)|与 NPS 采用相同维护分支。未连接服务端。|
|[nps](../plugins/nps)|1.2.0 → 1.2.2|更新至 [0.26.41](https://github.com/yisier/nps/releases/tag/v0.26.41)|采用 yisier/nps。新装默认不启动。先设本机内网管理地址和管理员凭据。未携带旧证书或预设口令。|
|[openp2p](../plugins/openp2p)|3.25.11.1 → 3.25.13|[3.25.11](https://github.com/openp2p-cn/openp2p/releases/tag/v3.25.11)|现有核心与官方包一致。管理器要求三段版本号，插件号单独调整。|
|[pppoe_scan](../plugins/pppoe-scan)|1.0.0 → 1.0.2|[pppd 2.5.3-dev](https://github.com/ppp-project/ppp/releases/tag/v2.5.5)|上游 PPP 发行线为 2.5.5，保留原仓库的路由器适配程序。未执行网络探测。|
|[smartdns](../plugins/smartdns)|2.0.0 → 2.0.2|更新至 [smartdns Release48.5](https://github.com/pymumu/smartdns/releases/tag/Release48.5)|保留原自定义配置，程序版本命令显示 2026.11.20。|
|[socat](../plugins/socat)|1.1.9 → 1.1.11|固件自带 1.7.3.4|插件仅提供配置入口，调用系统程序。未替换固件文件。|
|[socks5](../plugins/socks5)|4.2.1 → 4.2.3|更新至 [mihomo v1.19.35](https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.35)|沿用爱快配置格式，手机端规则和节点改为卡片，取消系统账号改写。|
|[extapi](../plugins/socks5-extapi)|1.0.1 → 1.0.3|原插件脚本|依赖 SOCKS5。仅通过已登录的原生插件接口管理。不再改写 Web 管理登录流程，旧外部接口不兼容。|
|[syslog](../plugins/syslog)|1.0.1 → 1.0.3|原插件脚本|沿用设备日志转发机制，不覆盖系统脚本。用于原生软件源安装与卸载测试。|
|[tailscale](../plugins/tailscale)|1.98.3 → 1.106.7|更新至 [1.106.6](https://pkgs.tailscale.com/stable/)|客户端和守护进程一并更新。未登录外部网络。|
|[uu](../plugins/uu)|2.0.0 → 2.0.2|运行时由厂商下发|通过 HTTPS 读取分发清单。未下载或运行账号关联组件。|
|[vidblock](../plugins/vidblock)|2.0.0 → 2.0.2|原插件脚本|沿用原插件脚本。未做真实流量测试。|
|[vlmcsd](../plugins/vlmcsd)|1.1.9 → 1.1.11|原仓库程序，版本未确认|仅做插件生命周期和页面检查，未进行激活或功能验证。|
|[vnt](../plugins/vnt)|1.2.7 → 1.2.17|更新至 [1.2.16](https://github.com/vnt-dev/vnt/releases/tag/v1.2.16)|保留 1.x 稳定分支。2.0.13 与 1.x 不互通。|
|[vnts](../plugins/vnts)|1.0.2 → 1.2.13|[1.2.12](https://github.com/vnt-dev/vnts/releases/tag/v1.2.12)|核对 1.x 原程序，2.0.9 与 1.x 不互通。新装需自行设置账户和口令。|
|[vremote](../plugins/vremote)|1.2.5 → 1.2.7|原插件脚本|沿用原插件逻辑，新装默认不开启代理，未绑定手机账号。|
|[zerotier](../plugins/zerotier)|1.1.9 → 1.16.3|更新至 [1.16.2](https://github.com/zerotier/ZeroTierOne/releases/tag/1.16.2)|1.16.2 源码交叉编译，静态客户端，无附加控制器或 Rust SSO。见[重建脚本](../plugins/zerotier/build_zero.py)。|

## 本次界面验证

本表中的包修订号对应构建 202612162030。31 款插件的主页面、部分标签页和弹窗共 49 种界面状态。Chromium 常规视图检查 320、390、844 和 1280 像素宽度，Chromium 和 WebKit 触屏模拟分别检查 320、390 和 844 像素。浏览器使用本机 4.0.318 静态资源与模拟数据。测试范围、数量和限制见[界面检查](ui-4.0.318.json)。以下虚拟机与组件记录保留各自原始版本和摘要。

## 既有功能测试边界

在带插件管理的 4.0.318 x86_64 隔离虚拟机上分别测试 10001 和 10002。加入岚途分流之前的 30 款插件均通过了原生上传安装、已安装列表、IPK 摘要、管理页加载、只读状态请求、卸载和移除检查。390 像素下检查初始页面宽度，未穷举所有弹窗或操作。12 款额外检查了程序版本或运行环境。

岚途分流单独测试。两版均通过本地 IPK 安装、脚本校验与应用、原生规则回读、隔离网络内的 TCP 转发、撤销及卸载。10001 另测了重启自动恢复。页面通过模拟管理接口验证，未在已登录的路由器网页上操作。

此前的原生插件市场测试使用虚拟机回环地址的临时镜像。两版均核对了 30 个条目和 30 个图标，并通过插件市场安装 Docker 安装助手和 Docker 容器，核对两份安装包的摘要后卸载并还原软件源。公开地址下载单独校验。没有向真实路由器写入配置。

未验证实体设备、ARM64 或 MIPSLE 运行、真实业务流量、外部账号、全部服务启停、已有业务数据迁移和长期稳定性。请先备份。第三方程序各自遵循上游许可。

## Docker 既有功能验证

**1.1.25 和安装助手 1.0.1**　建议覆盖安装新版助手并重新加载管理页，旧助手只接受旧包。在 10002 的隔离环境中，未经适配的插件市场在 30.02 秒中止了请求，界面仍显示“插件安装中”，47.22 秒时后台已经装完。安装新版助手后，匹配的市场页面会将标记为 plugins_v4 的 Docker 1.1.25 安装及更新按钮指向助手。其他来源和版本保持原行为。助手还提供「选择本地 IPK」，可以离线安装。

在 10001 上从旧助手升级后使用本地文件，在 10002 上先用市场装助手，再通过隔离的 HTTPS 镜像下载 Docker。两版均完成安装、打开插件、核验摘要和卸载还原。1 GiB 的 10001 测试中，1.1.24 和 1.1.25 安装时的最低可用内存分别约为 69 MiB 和 144 MiB，仅代表这次测试。10002 的停用升级测试保留了原工作盘和停用设置。另一次重启后，助手和 8 个 Docker 组件均通过校验。重启后插件可能需要几分钟才能重新显示。请查看[本次安装测试记录](docker-install-4.0.318.json)。

在两版隔离环境中通过正常的管理接口安装和启动 Docker。使用临时 ext4 工作盘，Docker 与 Compose 各自运行本地测试容器，并核对固定输出。原生应用市场在服务启用后可打开本地安装文件选择框。保留原生应用的下载、签名、登录和权限检查。未在外网上拉取镜像或安装第三方商店应用。

安装助手在管理浏览器中下载指定版本 IPK，按包内清单核对字节数和 SHA-256，确认本地环境后才调用管理器安装。已有系统 Docker 时不接管。之前在 10002 测试了在停用服务后，通过原生手动安装入口将 Docker 插件从 1.1.23 升级到 1.1.24。新的工作盘没有原盘的网络信息，若存在同名网桥，请先停用服务，切回原盘或在允许中断网络时重启路由器。助手识别不到当前管理页面版本时，会保留原页面并显示提示。参见[使用说明](../plugins/dockerentry/)和[旧版验证记录](docker-4.0.318.json)。

## 复核材料

- [双版本测试明细](runtime-4.0.318.json)记录本地实测包摘要。不同系统的 gzip 压缩结果可能不同，部署前会校对解压后的完整 TAR 内容。下载文件以发布目录的 SHA256SUMS 为准。
- [核心程序和镜像校验](core.json)、[网络组件校验](network.json)、[其余插件记录](other.json)和[包内容摘要](../tests/verified-contents.json)。
