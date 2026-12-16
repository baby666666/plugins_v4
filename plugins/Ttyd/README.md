# Ttyd 终端 1.1.11

适用于带插件管理的 iKuai 4.0.318 x86_64，ID 10001、10002。

## 安装与查看

下载 [Ttyd 1.1.11 单独安装包](https://baby666666.github.io/plugins_v4/ipk/plugin-Ttyd-x86_64-v1.1.11-Build202612161430.ipk)，在「插件管理 → 插件市场 → 手动安装插件」上传 IPK。已有 1.1.10 可以直接手动覆盖。如果管理页已打开，请关闭旧页再重新进入。旧版市场可能不显示自动更新。

打开「Ttyd 终端」并点「启动」，会直接显示系统概览。命令栏可以输入以下只读查询。系统不会把输入行直接交给 Shell。

|要查看的内容|命令|
|---|---|
|运行时间、时间、内核| `uptime`、`date`、`uname -a` |
|处理器与负载| `cpu`、`load` |
|内存与磁盘| `free -m`、`df -h` |
|接口、路由、收发计数| `ip addr`、`ip route`、`net` |
|进程号、状态和进程名| `ps`、`ps \| head 10` |
|每 5 秒更新| `watch net`，输入 `watch off` 或按 Ctrl+C 停止 |

输入 `help` 查看命令。停止后清除页面上的查询历史。只读命令不需要开启 SSH，请勿在该命令栏输入任何密码。

## 登录系统 SSH

使用受信任的 HTTPS 管理地址。若路由器已有可用的原生 SSH 服务，点「SSH 登录」，在嵌入的终端按系统提示登录。首次连接请核实主机指纹。登录账号和允许使用的命令由原生 SSH 服务决定，Web 管理员身份不自动授予系统 Shell。未提供 Shell 的账号只能使用系统许可的控制台功能。

SSH 关闭时，插件会提示当前状态，不会自动修改「系统管理 → 登录管理 → 远程访问」。原生远程维护可能对其他网络开放。仅需查看路由器时保持关闭即可。用完请选择「断开」或「停止」。

## 连接方式

- Ttyd 1.7.7 仅使用路由器上的 Unix 套接字，插件没有新增 TCP 监听。管理端沿用已登录的原生插件接口。
- SSH 由路由器自带的 dbclient 连接本机 127.0.0.1 的系统配置端口。不会创建账号、设置预置口令或改写原生登录流程。
- 页面使用 xterm.js 6.0.0 和 FitAddon 0.11.0。管理请求中的终端按键及输出使用 TweetNaCl 1.0.3 和 Go NaCl box 加密，独立于 SSH 自身的验证。管理页仍需要安全的 HTTPS 环境。
- 终端断开或连续约 20 秒没有浏览器请求时结束本次转接。连续 10 分钟无键盘输入时也会断开。最多 3 个同时打开的登录窗口。

## 重建适配程序

使用 Go 1.26.4，在本目录执行以下命令。依赖由 [go.mod](bridge/go.mod) 和 [go.sum](bridge/go.sum) 固定。上游许可见 [NOTICES](bridge/NOTICES.txt) 及 [vendor](html/vendor)。

```sh
cd bridge
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -buildvcs=false -ldflags='-s -w' -o ../data/terminal .
```

之后在仓库根目录使用 [构建流程](../../README.md)。还原先前验证的版本时请核对 [测试记录](../../docs/ttyd-4.0.318.json) 中的安装包 SHA-256。
