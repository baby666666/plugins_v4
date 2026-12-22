# 浏览器虚拟机

本目录对应 [Ttyd 1.1.13 的浏览器资源](../../html/vm/)。模拟器按按钮启动，在独立的 Web Worker 中运行。只接入虚拟串口。所有运行文件均由路由器静态页面提供，不加载外部脚本。

- 模拟器使用 [v86 0.5.494](https://registry.npmjs.org/v86/-/v86-0.5.494.tgz) 的 `build/libv86.js` 和 `build/v86.wasm`，未修改。SHA-512 为 `sha512-ADC7I/RMC7u/FSgYv8d68I3DkL2+drxalZsjMXKqJ/XIbM62KvHvk4mFAjavloQSH0svkFY72EUzg5RM34BQug==`（npm integrity）。[BSD 许可](../../html/vm/LICENSE.v86)。
- BIOS 和 VGA BIOS 取自 [v86 同一提交的 bios 目录](https://github.com/copy/v86/tree/3d290f2fcdde31e41a70374fc87fc6ba19bc6849/bios)。Git blob 分别为 `8c9ab8ffea3b4e4d5fbbbe63a43ceaf2dcb501c7` 和 `bd393e2b5edb10c04a822fb9e7c02b7cb4ffa6f5`。[LGPL 许可](../../html/vm/COPYING.LESSER)。
- 本目录提供 [SeaBIOS 1.16.2 源码](https://www.seabios.org/downloads/seabios-1.16.2.tar.gz)、配置文件和上游构建脚本。重建正式版时，将源包解压到单独的目录，以 `seabios.config` 作为该目录中的 `.config`，在该目录中运行 `make`。所用文件是 `out/bios.bin` 和 `out/vgabios.bin`。上游脚本后半段另行生成调试版，本插件没有使用调试版。
- [内核和临时文件系统](../guest/) 只供模拟器加载。所有运行资源的 SHA-256 收录在 [other.json](../../../../docs/other.json)。
