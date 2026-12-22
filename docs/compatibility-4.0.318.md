# 4.0.318 插件版本和测试范围

基线为 [baby666666/plugins 的 5f53c32](https://github.com/baby666666/plugins/commit/5f53c32c5a3404d0e35cae6fdf97619b19afa6b6)。仓库保留原有插件标识以便管理器识别。插件版本与上游程序版本分别列出。

新增 Docker 安装助手和 IKBind，现有 31 款。原 29 款中有 17 款更换了主要程序，12 款保留原程序、沿用设备组件或使用脚本。仅对可核验且适配现有接口的程序升级。其他固件的[内置插件索引](https://github.com/iKuaiPatch/plugin_reverse/blob/main/plugins/plugins.json)包含不同架构和接口的同名组件，未作为本外部软件源的升级包。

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
|[ikbind](../plugins/ikbind/)|1.0.16 → 1.0.19|基于 sing-box 1.14.10 修改，[源码及构建步骤](../plugins/ikbind/source/BUILD.md)|独立出口 · SOCKS5。仅限 x86_64，已验证固件 ID 10001 虚拟机。新装按私网 IPv4 绑定，支持 LAN 和 VPN，未绑定地址继续使用原线路。|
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

## IKBind 1.0.19 安装和升级

**初次安装**　在爱快 4.0.318 x86_64 外部插件版控制面板添加软件源 `https://baby666666.github.io/plugins_v4`。进入插件市场，点击「更新软件源」，选择「独立出口 · SOCKS5」，确认版本 1.0.19 后安装。请从未绑定的终端管理路由器。

1. 在「代理节点」添加 SOCKS5 服务器。上游 DNS 要支持 TCP 查询，普通 UDP 和 QUIC 需要节点支持 UDP ASSOCIATE。
2. 在「终端绑定」添加爱快收到的私网源 IPv4，选目标代理，保存草稿并点击「应用更改」。新装无需选择接口或网段。首次生效后核对「运行中」和「仅绑定的 IPv4」。
3. 已绑定地址的 IPv4 业务和 DNS 走指定节点，换绑会断开该地址的旧连接。暂停或节点失效时阻断对应地址。删除绑定并应用后，该地址恢复爱快的原有策略。未绑定地址沿用原策略。

**从旧版升级**　先备份配置和原始 CSV，隔离受管终端，保留独立管理入口。若插件市场没有更新按钮，可下载[构建 202612221142 的 1.0.19 IPK](https://baby666666.github.io/plugins_v4/ipk/plugin-ikbind-x86_64-v1.0.19-Build202612221142.ipk)，在「手动安装插件」中选包覆盖安装，无需先卸载。请用[软件源校验表](https://baby666666.github.io/plugins_v4/SHA256SUMS)中对应文件的 SHA-256 核对下载。重新打开页面，检查版本、节点和绑定数量。

原有专用入口设置会保留。要切到按 IP 分流，请在终端隔离期间解除旧管控并应用，再到「接管设置」选择「仅绑定的 IPv4」，核对绑定并勾选「启用绑定代理」，应用后先用一台测试终端核对出口、DNS 和断网保护。解除管控时原地址可能直连。

**使用边界**　给每个终端分配唯一且固定的私网 IPv4，并限制接入端可用的源地址。不同用户在进入爱快前共用一个 NAT 地址时，无法按用户区分。VPN 客户端需要将默认路由和 DNS 送入隧道。此模式不处理 IPv6 和隧道外的流量。要求严格断网时，请单独限制 IPv6，禁用可能绕过防火墙的流量加速，配置独立的禁止直连策略，并在客户端设置 VPN 断线保护。

### 1.0.19 验证范围

在爱快 4.0.318 外部插件版 ID 10001 的 x86_64 虚拟机上手动安装。QEMU TCG 配置为 4 核、2 GiB，WAN 和 LAN 各使用四条 VirtIO 队列。实验 WAN 在同一地址的不同端口模拟 200 个 SOCKS5 节点。验证了虚拟 LAN、WireGuard、OpenVPN UDP、OpenVPN TCP 和 L2TP。WireGuard 和每种 OpenVPN 传输各使用两个对端承载 200 个地址，L2TP 使用两条 PPP 会话。

从首次启用至测试结束，4,235 个请求经正确节点，184 个请求保留原线路，35 个预期阻断的请求均被阻断。通过客户端返回值和抓包核对，未发现本批测试中的业务或 DNS 串线、意外直连。覆盖批量换绑前后、暂停、删除、代理故障、插件进程强制终止与修复、路由器重启恢复。未在换绑和引导的每一瞬间持续发包，未测实体云服务器、公网代理和旧版就地升级。

## IKBind 1.0.16 历史测试范围

在线安装 1.0.15 后，真实固件在写入时只返回通用成功码，导致页面无法确认分片上传与批量提交。1.0.16 改用 show 读取分页和状态。每次写入通过操作名和随机请求标识核对一次性回执，回执缺失时提示重新读取，避免重复提交。

在 Apple Silicon 上用 QEMU TCG 模拟 4 核、2 GiB 的 x86_64 爱快路由器，LAN 和 WAN 各有四条 VirtIO 队列。软件源请求通过隔离管理链路连接 GitHub Pages。业务网和测试代理均位于隔离实验环境，200 个内网 IPv4 各绑定一个 SOCKS5 端点，端点位于同一辅助机的不同端口。测试结果如下。

- 在未预装插件的副本上用原生市场在线安装 1.0.16，磁盘中的 IPK、可执行文件和图标摘要均匹配。另在已运行 1.0.15 且保存了 200 条规则的副本上使用手动覆盖安装，规则保留，升级前后各 1,000 次探测均正确返回。
- 批量导入 200 个节点和 200 条绑定，再将 200 条绑定一次性轮换。进程 PID 保持不变。连续切换期间 14,847 次探测中有 1 次 TCP 和 3 次 UDP 中断，均发生在确认前。确认后的 7,792 次请求全部走新节点。切换前后各 200 路 QUIC 握手和数据回传均成功。
- 主动停掉一个节点后，受影响终端的普通 TCP、UDP、三类 DNS 和 QUIC 均失败。相邻节点正常。恢复节点后两端均可正常使用。路由器重启后自动恢复 200 条绑定，页面逐条回读一致。重启离线期间存在预期中断。
- 启用前 12 条直连对照均被识别。启用后的 WAN 和管理口抓包未发现测试业务或 DNS 直连、串线或跨终端共享 DNS 连接。测试覆盖外部 TCP/UDP DNS 与发往网关的 UDP DNS。只核对了 IPv6 启动阻断规则，未进行完整双栈业务测试。上述结果不包含真实公网代理、云服务器和新版长时间压测。

1.0.16 初装默认关闭。**该版本启用后会接管整个所选接口**，请从其他接口管理路由器，并在爱快原生防火墙或上游设备预先配置独立的禁止直连策略。普通 UDP 和 QUIC 需要节点支持 UDP ASSOCIATE。先用一台非管理终端验证出口、DNS 和断网保护。

## IKBind 1.0.15 历史测试范围

以下数据仅适用于旧构建 202612220027。该版本 在爱快 4.0.318 x86_64 外部插件版 ID 10001 上单独测试。QEMU TCG 模拟机配置为 4 核、2 GiB 内存、两张 VirtIO 网卡各四队列。200 个内网 IP 分别绑定同一台辅助机上的 200 个模拟 SOCKS5 端点。每路每秒发送 50 个 UDP 包，连续 30 分钟，1,800 万包全部正确返回。另测了 QUIC、动态换绑、代理中断、插件进程异常退出、覆盖升级和路由器重启。换绑确认前有 4 次请求中断。测试未覆盖 ID 10002、真实云服务器或公网代理。

IKBind 的安装包已在 Chromium 离线模拟接口下检查终端绑定、代理节点、导入、接管设置和运行检查五种界面。常规视图 20 项和触屏模拟 15 项均通过。

## 既有界面验证

除 IKBind 外，表中 30 款插件对应构建 202612162030，保留 44 种界面状态的页面清单。[界面检查](ui-4.0.318.json)中的汇总数沿用当时全批 31 款插件、49 种界面状态的记录，不含 IKBind。Chromium 常规视图检查 320、390、844 和 1280 像素宽度，Chromium 和 WebKit 触屏模拟分别检查 320、390 和 844 像素。浏览器使用本机 4.0.318 静态资源与模拟数据。以下虚拟机与组件记录保留各自原始版本和摘要。

## 既有功能测试边界

在带插件管理的 4.0.318 x86_64 隔离虚拟机上分别测试 10001 和 10002。此前批次的 30 款插件均通过了原生上传安装、已安装列表、IPK 摘要、管理页加载、只读状态请求、卸载和移除检查。390 像素下检查初始页面宽度，未穷举所有弹窗或操作。12 款额外检查了程序版本或运行环境。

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
