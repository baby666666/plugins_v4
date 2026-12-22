# IKBind 1.0.16 · Build 202612221020

[下载对应源码与离线依赖](IKBind-1.0.16-source.zip)。包含基于 sing-box 1.14.10 的修改、管理页面、打包脚本和 Go 模块。授权说明见插件目录的 LICENSE、COPYING 和 NOTICE。

使用 Go 1.26.12、Python 3.11 及 POSIX shell。在独立目录中解压后运行以下命令。

```sh
cd IKBind-1.0.16
sh tests.sh
sh build.sh
```

`feed/ipk/` 保存生成的 x86_64 安装包。仓库的全量构建使用插件目录中的可执行文件和管理页面，源码压缩包不会装到路由器。比较跨平台构建时，可核对解压后的 TAR 摘要和二进制文件。
