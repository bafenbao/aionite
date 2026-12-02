这是 **aioNite** 的一次易用性与 Linux 模拟器更新，为主机模式加入显示器 / 音频切换、Flatpak / Snap 模拟器发现，并完善合并游戏的一致性体验。

> 版本说明：v1.0.1 发布时项目名称仍为 OpenPlay，因此下文附件文件名和仓库链接保留历史名称。

## 自 `v1.0.0` 以来的变化

### 新增

- **主机模式显示器与音频输出切换**：进入主机模式时自动切换到已配置的目标显示器（电视 / 副显示器）和音频输出设备；退出或关闭应用时恢复之前的显示器和音频设备。
- **Linux 模拟器发现（Flatpak / Snap / 系统）**：在添加主机向导和模拟器设置中自动检测 Linux 上已安装的独立模拟器与 RetroArch，包括 Flatpak 和 Snap 的 `.desktop` 条目。
- **RetroArch 核心目录与 `.so` 解析**：解析 `retroarch.cfg` 中的 `libretro_directory`，在原生和沙盒化 RetroArch 环境中定位已安装的 `.so` Libretro 核心。

### 改进

- **主机模式合并游戏一致性**：在主机模式中选择合并游戏的特定平台副本时，现在可像桌面模式一样保留共享 artwork、描述、评分和 HowLongToBeat 元数据。
- **Linux 文件选择器**：增加 `.so` Libretro 核心筛选支持，并扩展 Linux 软件包和可执行文件筛选扩展名。
- **手柄与启动器优化**：改进模拟器启动参数解析、控制器上下文处理和目标显示器上的全屏恢复行为。

## 下载

| 平台               | 推荐安装包                           | 其他格式                                                                                                     |
| :----------------- | :----------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| **Windows（x64）** | `OpenPlay-Setup-1.0.1-win-x64.exe`   | `OpenPlay-Update-1.0.1-win-x64.zip` _（便携版 / 更新器）_                                                    |
| **Linux（x64）**   | `OpenPlay-Setup-1.0.1-linux-x64.bin` | `OpenPlay-1.0.1-linux-x64.AppImage` · `OpenPlay-1.0.1-linux-x64.deb` · `OpenPlay-Update-1.0.1-linux-x64.zip` |

> **Linux `.bin` 快速开始：** `chmod +x OpenPlay-Setup-1.0.1-linux-x64.bin && ./OpenPlay-Setup-1.0.1-linux-x64.bin`

**完整变更记录**：https://github.com/Screamycat/OpenPlay/compare/v1.0.0...v1.0.1
