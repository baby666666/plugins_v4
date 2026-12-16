# 浏览器离线 Linux 客体的源码及重建方法

本目录对应 Alpine Linux 3.23 x86 的 Linux 6.18.68-0-virt 和 BusyBox 1.37.0-r31。两个程序均取自 Alpine 签名的原包。自定义文件系统由 [rebuild.py](rebuild.py) 的 `initramfs()` 生成，启动脚本为 [init](init)。脚本在客体中创建临时会话，使用 `guest` 用户、`/dev/ttyS0` 和 `/work`。内存中的文件随虚拟机关闭而消失。

## 取得源码

在本目录运行以下命令。需要 Python 3.11 或更高版本。仓库版只额外下载 [Linux 6.18 原始源码](https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.18.tar.xz)，共 154,309,096 字节。完整源码包已经包含这个文件，可加 `--offline` 进行离线核验。

```sh
python3 rebuild.py sources
```

脚本核验 [SHA512SUMS](SHA512SUMS)，然后逐项核对两份 APKBUILD 中的 22 个内核输入和 76 个 BusyBox 输入。Linux 原包的 SHA-512 为 `88599ffdec96d150c1feb9b261ba93bb0301a9d0e1ad6bef7aeab1f5372cbfc57d8b43c7e902bd8f76921d1dbd8189663c142ea869e51d0e2b483b150ee00fe0`。各组件的许可证和版权声明保留在源码中，常用许可文本另见 [licenses](licenses)。

| 组件 | 对应源码及构建输入 |
| --- | --- |
| Linux | [Linux 6.18](https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.18.tar.xz) 配合 [6.18.68 稳定版补丁](https://cdn.kernel.org/pub/linux/kernel/v6.x/patch-6.18.68.xz)，后者按 APKBUILD 命名为 `sources/patch-6.18.68.patch.xz`。许可见 [COPYING](licenses/COPYING)、[GPL-2.0](licenses/GPL-2.0) 和 [Linux-syscall-note](licenses/Linux-syscall-note) |
| Alpine 内核构建材料 | [main/linux-lts](https://github.com/alpinelinux/aports/tree/3b3df12c3f396e00f30721c6a414a255af39b322/main/linux-lts) 的 21 个原始文件已收录在 [aports-linux-lts-3b3df12c.tar.gz](sources/aports-linux-lts-3b3df12c.tar.gz)。x86 虚拟机使用 `virt.x86.config`，官方包实际配置见 [config-6.18.68-0-virt](sources/config-6.18.68-0-virt) |
| BusyBox | [上游 1.37.0](https://busybox.net/downloads/busybox-1.37.0.tar.bz2) 已收录在 [busybox-1.37.0.tar.bz2](sources/busybox-1.37.0.tar.bz2)，许可为 [GPL-2.0-only](licenses/BUSYBOX-LICENSE) |
| Alpine BusyBox 构建材料 | [main/busybox](https://github.com/alpinelinux/aports/tree/8c52e01869b07e2731a88b5744d52829974d0fe9/main/busybox) 的 81 个原始文件已收录在 [aports-busybox-8c52e018.tar.gz](sources/aports-busybox-8c52e018.tar.gz)，包含配置、补丁及构建命令 |
| 静态构建依赖 | 按 BusyBox 对应 aports 提交的版本附带 [musl 1.2.5](https://musl.libc.org/releases/musl-1.2.5.tar.gz)、[utmps 0.1.3.1](https://skarnet.org/software/utmps/utmps-0.1.3.1.tar.gz)、[skalibs 2.14.4.0](https://skarnet.org/software/skalibs/skalibs-2.14.4.0.tar.gz) 的上游源码与 [musl](licenses/musl-COPYRIGHT)、[utmps](licenses/utmps-COPYING)、[skalibs](licenses/skalibs-COPYING) 许可文本 |

## 用官方二进制重建

此方式需要 OpenSSL。脚本将两个指定版本的官方 APK 下载到 `cache/`，验证固定 SHA-256、[Alpine 官方公钥](https://github.com/alpinelinux/aports/blob/3b3df12c3f396e00f30721c6a414a255af39b322/main/alpine-keys/alpine-devel%40lists.alpinelinux.org-61666e3f.rsa.pub) 签名、平台、构建提交及程序内容。提取和打包过程不执行客体程序。已有这两个原包时可放入 `cache/` 并加 `--offline`。如果 Alpine 仓库已替换这些旧版本，使用下节的源码构建方法。

```sh
python3 rebuild.py guest
```

| 文件 | SHA-256 |
| --- | --- |
| [linux-virt-6.18.68-r0.apk](https://dl-cdn.alpinelinux.org/alpine/v3.23/main/x86/linux-virt-6.18.68-r0.apk) | `065e5a4f67d1c081a22c2e884f2b9f26508ce5ccbcc7980e0761aafffd010d86` |
| [busybox-static-1.37.0-r31.apk](https://dl-cdn.alpinelinux.org/alpine/v3.23/main/x86/busybox-static-1.37.0-r31.apk) | `58789434a5dc114de3165dd4962c9f18365dc8c059ad2aec1953cec2be96045b` |
| `bin/busybox.static` | `ba73f82727e0b11dd6261541274e1f54144168467110aaa6ad4f710a723419c7` |
| `out/vmlinuz-virt` | `336f7e84d83c053544c0e63fb86c15786afeadc0dc30087845549143ec8e30b0` |
| `out/initramfs.cpio.gz` | `02e527bb8e7a063c68fc82d46ecbb34fcd1eb6501d97bd5d34b8a1dbbd82e4a6` |

已用 Python 3.11.16 和 zlib 1.2.12 核对以上结果。不同 zlib 版本可能生成不同的压缩字节。

## 从源码构建

先完成源码核验。在独立的 Alpine 3.23 **x86** 构建环境准备 [abuild](https://wiki.alpinelinux.org/wiki/Building_packages)，使用普通构建账户。两个 APKBUILD 列出所需依赖。内核编译需要较多磁盘空间与时间。

```sh
set -e
src="$PWD/sources"
work=$(mktemp -d)
tar -xzf "$src/aports-linux-lts-3b3df12c.tar.gz" -C "$work"
tar -xzf "$src/aports-busybox-8c52e018.tar.gz" -C "$work"
(cd "$work/main/busybox" && abuild -r -s "$src")
(cd "$work/main/linux-lts" && abuild -r -s "$src")
```

在 abuild 输出的 `linux-virt` 和 `busybox-static` 子包中分别取出 `boot/vmlinuz-virt` 和 `bin/busybox.static`，保存到本目录，然后运行以下命令。该方式允许使用自己重编译的程序。工具链、构建日期与依赖可能影响产物，未实际重编译整个内核。

```sh
python3 rebuild.py pack --kernel ./vmlinuz-virt --busybox ./busybox.static
```

## 测试客体

将 `out/vmlinuz-virt` 与 `out/initramfs.cpio.gz` 分别作为 v86 的 `bzimage` 和 `initrd`。在无网络、无共享目录、无主机磁盘的虚拟机中连接第一个虚拟串口。已测试 192 MiB 内存和以下启动参数。

```text
console=ttyS0,115200n8 tsc=reliable random.trust_cpu=on quiet loglevel=3 rdinit=/init ttycols=42 ttyrows=19
```

进入提示符后运行 `stty size` 应得到 `19 42`。若省略尺寸参数，默认使用 24 行 80 列。`exit` 会输出 `[OFFLINE_LINUX_EXIT]`，随后客体关机或停机。
