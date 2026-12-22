# IKBind 1.0.19 · Build 202612221142

[下载对应源码与离线依赖](IKBind-1.0.19-source.zip)。包含基于 sing-box 1.14.10 的修改、管理页面、打包脚本和 Go 模块。授权说明见插件目录的 LICENSE、COPYING 和 NOTICE。

使用 Go 1.26.12、Python 3.11 及 POSIX shell。在独立目录中解压后运行以下命令。

```sh
cd IKBind-1.0.19
sh tests.sh
sh build.sh
```

`feed/ipk/` 保存生成的 x86_64 安装包。仓库的全量构建使用插件目录中的可执行文件和管理页面，源码压缩包不会装到路由器。比较跨平台构建时，可核对解压后的 TAR 摘要和二进制文件。

源码 ZIP 的 SHA-256 为 `c30c985ad50ce52f54e56564b590a7f2e35d591cb08afb2c38374a3d28940337`。IPK 解压后的 TAR SHA-256 应为 `57df3dccfa2c44eaf751503239b9f98c547b35991f9b5b1ac5e27237c566ab15`。在仓库根目录运行 `node --test tests/ikbind.cjs` 可以核对管理接口和按 IP 绑定的启用逻辑。安装与升级步骤见[兼容性说明](../../../docs/compatibility-4.0.318.md)。
