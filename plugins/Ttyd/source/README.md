# BusyBox 1.37.0 对应源码

Ttyd 的本机登录功能使用 [Alpine Linux 3.23 x86_64 的 busybox-static 1.37.0-r31](https://pkgs.alpinelinux.org/package/v3.23/main/x86_64/busybox-static)。插件使用该包的 `bin/busybox.static` 原始程序。BusyBox 的许可证为 GPL-2.0-only，见 [COPYING](COPYING)。该文件逐字节复制自上游源码包中的 `busybox-1.37.0/LICENSE`。

## 源码和构建材料

| 文件 | 内容 |
| --- | --- |
| [busybox-1.37.0.tar.bz2](busybox-1.37.0.tar.bz2) | [上游源码原包](https://busybox.net/downloads/busybox-1.37.0.tar.bz2) |
| [aports-busybox-8c52e018.tar.gz](aports-busybox-8c52e018.tar.gz) | 对应的 [Alpine 构建目录](https://github.com/alpinelinux/aports/tree/8c52e01869b07e2731a88b5744d52829974d0fe9/main/busybox)，含构建脚本、44 个补丁、配置和配套文件，共 81 项 |
| [APKBUILD](APKBUILD) | 从上述构建目录原样复制，便于查阅版本、依赖、构建步骤和校验值 |
| [SHA512SUMS](SHA512SUMS) | 本目录四个发布文件的 SHA-512 校验清单 |

官方 APK 的构建提交是 `8c52e01869b07e2731a88b5744d52829974d0fe9`。归档前已核对全部 81 个文件的 Git 对象标识和目录树 `73dd17debca388da8a06483c4502a911c814fe19`，并按 APKBUILD 核对全部 76 项 SHA-512，包括上游源码及 75 个随附文件。

## 重建

在已配置 [Alpine abuild 构建环境](https://wiki.alpinelinux.org/wiki/Building_packages) 的 Alpine 3.23 x86_64 上，以普通构建用户在本目录运行以下命令。构建依赖由 APKBUILD 列出。建议在独立的构建环境中操作。

```sh
sha512sum -c SHA512SUMS
work=$(mktemp -d)
tar -xzf aports-busybox-8c52e018.tar.gz -C "$work"
cmp APKBUILD "$work/main/busybox/APKBUILD"
mkdir "$work/distfiles"
cp busybox-1.37.0.tar.bz2 "$work/distfiles/"
cd "$work/main/busybox"
abuild -r -s "$work/distfiles"
```

目标子包为 `busybox-static`，其中静态程序的路径是 `bin/busybox.static`。构建工具链和依赖版本可能影响重建文件的字节内容。此次归档核验了实际采用的官方二进制和对应源码，未执行重编译。

| 官方产物 | SHA-256 |
| --- | --- |
| [busybox-static-1.37.0-r31.apk](https://dl-cdn.alpinelinux.org/alpine/v3.23/main/x86_64/busybox-static-1.37.0-r31.apk) | `8f0e3a6bc31df93b2f6933ce0b33c880b818c2dff8eb06d3345d1c6e93f3ab59` |
| `bin/busybox.static` | `861096954daffbc5ddf1014378eaed564f3a6b734d068f1bc92bbb9eb7ffbed9` |
