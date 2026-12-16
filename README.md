# iKuai 4.0.318 插件源

来自 [baby666666/plugins 的 5f53c32 快照](https://github.com/baby666666/plugins/tree/5f53c32c5a3404d0e35cae6fdf97619b19afa6b6)，独立维护 29 款外部插件。目标平台为带插件管理的 4.0.318 x86_64，型号 ID 10001 和 10002。

## 在路由器添加软件源

进入「插件管理 → 控制面板 → 软件源管理」，添加下列地址并启用。返回「插件市场」刷新软件源。

```text
https://baby666666.github.io/plugins_v4
```

填写根地址即可，插件管理器会自行拼接文件路径。如果旧源与新源出现同名条目，暂时停用旧源后刷新。更新前请导出配置并备份持久化数据。请勿将新装测试视为旧配置迁移保证。

## 从源码构建

使用 Python 3.11，无第三方 Python 依赖。默认构建全部声明的架构，仅需 x86_64 时可在构建命令末尾加 `--arch x86_64`。

```sh
python3.11 build.py plugins build
```

输出包含 `plugins.json`、`img.tar.gz`、`ipk/` 和 `SHA256SUMS`。构建号固定以便复核，可用 `--build YYYYMMDDHHMM` 指定新批次。所有归档只包含对应架构的文件。
