<div align="center">

# aioNite

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./public/OpenPlayTitleOutline.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./public/OpenPlayTitle.svg" />
  <img src="./public/OpenPlayTitleOutline.svg" alt="aioNite" width="440" />
</picture>

### _新一代开源游戏启动器与游戏库管理器_

**原生支持 Windows 与 Linux • 动态封面 • 内置丰富功能 • 轻量无臃肿**

[![发布版本](https://img.shields.io/github/v/release/bafenbao/aionite?label=Release&color=783efe)](https://github.com/bafenbao/aionite/releases/latest)
[![许可证：GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![Tauri v2](https://img.shields.io/badge/Desktop-Tauri_v2-24C8DB?logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Backend-Rust-DEA584?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![React 19](https://img.shields.io/badge/Frontend-React_19-61DAFB&logo=react&logoColor=black)](https://react.dev)
[![支持平台](https://img.shields.io/badge/Platforms-Windows_%7C_Linux-555555?logo=linux&logoColor=white)](#跨平台与-linux-优势)

> **上游致谢**：本项目基于 [ScreamyCat/OpenPlay](https://github.com/Screamycat/OpenPlay) 修改而来，遵循 [GPL v3](LICENSE) 协议分发；上游版权归其原作者所有，本仓库的修改部分同样以 GPL v3 授权。

---

</div>

<br />

## 🌟 项目定位

PC 游戏生态离不开优秀开源项目的推动，我们也尊重这些项目的贡献：

- **Playnite**：在 Windows 游戏库聚合、精细化数据库定制和社区插件生态方面树立了标杆。
- **Lutris**：长期是 Linux 用户在深度 Wine 前缀配置、自定义运行器和社区安装脚本方面的首选。
- **Heroic Games Launcher**：提供了无需官方商店启动器即可下载和更新 Epic Games、GOG 游戏的跨平台客户端。

然而，随着游戏环境从 Windows 桌面扩展到 Linux 掌机（例如 Steam Deck），用户往往需要在不同方案之间取舍：

- **Playnite 仅支持 Windows**：基于 Microsoft WPF/.NET，无法原生运行于 Linux、SteamOS 或 Steam Deck，需要依赖笨重且脆弱的兼容层。同时，为了 artwork、成就、完成度和预告片等功能，用户通常需要安装、配置和维护十几个插件。
- **Lutris 以 Linux 为中心**：低层 Wine 配置能力出色，但没有 Windows 版本，界面偏工具化，缺少现代视觉设计、动态封面和统一成就追踪。
- **Heroic 是商店客户端，而非统一游戏库聚合器**：主要服务于 Epic、GOG 和 Amazon 游戏，不聚合完整 Steam 游戏库、复古模拟器游戏或多商店收藏。

**aioNite 的目标就是弥合这些差异：**

aioNite 基于 **Tauri v2** 和 **Rust**，使用系统 WebView 承载 React 界面，并将游戏库、扫描、同步和启动逻辑直接实现为 Rust 命令，旨在成为跨平台、快速响应的游戏收藏管理中心。动态视频封面、集成成就中心、实时 Steam 在线人数、HowLongToBeat 通关时长、YouTube 预告片、重复游戏合并和完整复古游戏支持均直接内置，**无需安装插件即可使用**。

---

## 📸 功能展示

<div align="center">

### 🖥️ 桌面分栏视图

_响应式游戏库布局：左侧是自适应动态封面网格，右侧是沉浸式玻璃拟态英雄背景，可展示透明 Logo、实时 Steam 在线人数、HowLongToBeat 通关时长、用户与媒体评分、自动完成状态与剧情通关检测、其他设备的游玩状态、社区更新说明以及即时视频预告片。_

<img src="./docs/media/desktop-split-view.gif" alt="aioNite 桌面分栏视图" />

---

### 🎨 SteamGridDB 素材浏览器

_直接在 aioNite 内搜索、预览和应用社区制作的竖版封面、英雄图、透明 Logo 和动态 WebM 海报。支持风格分类和一键下载，无需手动管理素材文件。_

<img src="./docs/media/steamgriddb-explorer.jpg" alt="aioNite SteamGridDB 素材浏览器" />

---

### 🏆 成就中心

_在一个统一的成就殿堂中，汇总现代游戏商店和复古模拟器的成就。实时查看全局解锁率、奖杯稀有度、总 gamerscore 和各里程碑完成百分比，覆盖 Steam、Epic Games 与 RetroAchievements。_

<img src="./docs/media/achievements-hub.png" alt="aioNite 成就中心" />

---

### 🕹️ 原生模拟器与智能 ROM 扫描

_将复古游戏与现代 PC 游戏统一管理。aioNite 可自动检测 Dolphin、PCSX2、DuckStation、RPCS3、mGBA、PPSSPP、Cemu、Ryujinx、Eden 等独立模拟器，以及 RetroArch Libretro 核心。指定 ROM 目录后，可清理镜像发布标签、合并多轨道 `.bin` 文件、识别主机平台并显示对应徽章，还可提取本地封面或从 SteamGridDB 抓取。_

<img src="./docs/media/native-emulation.png" alt="aioNite 模拟器管理" />

---

### 🎨 双模式主题引擎（桌面与主机）

_桌面模式和主机模式可独立定制，支持样式表热重载、独立的桌面与主机标签页，以及不可变的内置 **aioNite Console** 主题（`console-default`）。可实时调整海报圆角、卡片缩放、超宽屏安全区、背景变暗与模糊、烟雾色调和强调色，也可导入自定义 `.zip` 桌面或主机主题包。_

<img src="./docs/media/theme-manager.png" alt="aioNite 主题管理" />

---

### 📺 全屏主机模式（`F12`）

_专为电视与超宽屏设计的全屏界面，可清晰适配标准 16:9 电视和 32:9 超宽屏。随时按 `F12` 或从侧边栏切换，也可直接以主机模式启动：_

- **自定义启动画面与本地用户配置**：内置 aioNite 启动动画，可替换为任意 `.mp4`/`.webm` 视频；支持离线本地用户配置和动态背景，并可从已安装游戏及 ROM 中自动选择用户图标与封面。
- **横向轮播与扩展 2:3 封面网格**：全幅交叉淡入淡出英雄图，搭配标准 2:3 竖版游戏卡片、`LB`/`RB` 筛选预设、电影感全屏游戏详情（`概览`、`成就`、`预告片`、`新闻`）、轻微合成 UI 音效，以及带系统电源控制的主机系统菜单（`Start`）。

<img src="./docs/media/fullscreen-1.png" alt="aioNite 轮播视图" />
<img src="./docs/media/fullscreen-2.png" alt="aioNite 网格视图" />
<img src="./docs/media/fullscreen-3.png" alt="aioNite 游戏视图" />

---

### 🚀 Tauri v2 跨平台安装包

_通过 Tauri v2 为 Windows 和 Linux 生成安装包或便携包，使用系统 WebView，不捆绑独立的 Chromium 运行时。_

<img src="./docs/media/installer.png" alt="aioNite 安装向导" />

</div>

---

## ⚔️ 横向对比：aioNite、Playnite、Lutris 与 Heroic

每款启动器都有自己的设计理念和目标用户。以下从专用游戏库管理器的核心能力进行比较：

| 能力与功能                        |                                      **aioNite**                                       |        **Playnite**        |        **Lutris**         |   **Heroic Games Launcher**   |
| :-------------------------------- | :------------------------------------------------------------------------------------: | :------------------------: | :-----------------------: | :---------------------------: |
| _平台与架构_                      |                                                                                        |                            |                           |                               |
| **Windows 支持**                  |                                      ✅ **原生**                                       |        ✅ **原生**         |        ❌ _不支持_        |          ✅ **原生**          |
| **Linux 与 SteamOS / Steam Deck** |                                      ✅ **原生**                                       |      ❌ _仅 Windows_       |        ✅ **原生**        |          ✅ **原生**          |
| **技术栈**                        |                             **Tauri v2 + Rust + React 19**                             |      C# / WPF (.NET)       |       Python / GTK        | Electron (Chromium + Node.js) |
| **桌面运行时**                    |                      🟢 **系统 WebView，无独立 Chromium 运行时**                       |       🟡 WPF / .NET        |      🟢 GTK / Python      |  🔴 捆绑 Chromium / Node.js   |
| **完全离线优先（本地 SQLite）**   |                                  ✅ **是（零遥测）**                                   |         ✅ **是**          |         ✅ **是**         |           ✅ **是**           |
| **初始配置体验**                  |                                    ⚡ **开箱即用**                                     |      🔌 需要 10+ 插件      |   ⚙️ 配置运行器 / 脚本    |      ⚡ 登录商店即可使用      |
| _游戏库统一与管理_                |                                                                                        |                            |                           |                               |
| **通用多商店聚合**                |                         ✅ **所有商店 + 本地游戏 + 复古游戏**                          |      🔌 需要商店插件       |   ⚠️ 运行器 / 脚本抓取    |   ❌ 仅 Epic、GOG 与 Amazon   |
| **原生模拟器与 ROM 扫描**         |                         ✅ **内置（RetroArch 与独立模拟器）**                          |       🔌 内置 / 插件       |       👑 运行器引擎       |          ❌ _不支持_          |
| **跨商店重复游戏合并**            |                            ✅ **内置（交互式平台标签页）**                             |        🔌 需要插件         |        ❌ 条目独立        |           ❌ 不适用           |
| **Playnite 备份导入（.zip）**     |                                ✅ **内置（一键迁移）**                                 |        ✅ 原生导出         |         ❌ 不适用         |           ❌ 不适用           |
| **零停机快照与备份**              |                    ✅ **内置（自动轮换与便携 `.openplaybackup`）**                     |       🔌 扩展 / 手动       |      ❌ 手动复制文件      |           ❌ 不适用           |
| **跨设备云同步（文件夹同步）**    |                     ✅ **内置（Multi-Leader CRDT 与 PN-Counter）**                     |       🔌 第三方脚本        |       ❌ 手动 rsync       |           ❌ 不适用           |
| **存档位置发现与云存档版本**      |                 ✅ **内置（跨系统自动检测、手动路由与最新 X 版快照）**                 | 🔌 第三方（Ludusavi 插件） |          ❌ 手动          |     ✅ 内置（商店云存档）     |
| **直接商店下载与云存档**          |                                 ⚠️ 跳转商店 / 原生启动                                 |     ⚠️ 跳转商店客户端      |       🔧 自定义脚本       | 👑 **内置（Legendary/Nile）** |
| **Wine / Proton 前缀调优**        |                               ⚠️ 直接执行 / Steam Proton                               |         ❌ 不适用          | 👑 **高级深度运行器调优** |   ✅ 集成 Wine/Proton 工具    |
| _视觉、媒体与元数据_              |                                                                                        |                            |                           |                               |
| **动态视频封面**                  |                          ✅ **内置（WebM、MP4、APNG、GIF）**                           |         ❌ 仅静态          |         ❌ 仅静态         |           ❌ 仅静态           |
| **内置 SteamGridDB 素材浏览器**   |                                ✅ **内置（支持动画）**                                 |        🔌 需要插件         |        ⚠️ 基础抓取        |        ⚠️ 基础图片选择        |
| **内置视频预告片**                |                        ✅ **内置（商店 / YouTube / 本地视频）**                        |        🔌 需要插件         |        ❌ _不支持_        |          ❌ _不支持_          |
| **HowLongToBeat 通关时长**        |                                      ✅ **内置**                                       |        🔌 需要插件         |        ❌ _不支持_        |      ✅ 内置（HLTB API）      |
| **实时在线人数**                  |                        ✅ **内置（通过标题匹配覆盖所有平台）**                         |        🔌 需要插件         |        ❌ _不支持_        |          ❌ _不支持_          |
| **主题与视觉定制**                |      ✅ **内置（桌面 / 主机双模式主题管理、3+ 截图画廊、.zip 导入与应用内配置）**      |       🔌 自定义主题        |      ❌ 仅 GTK 主题       |          ⚠️ 固定配色          |
| **插件与扩展架构**                |                   ✅ **内置（专用插件管理、.zip 导入与应用内配置）**                   |        🔌 丰富插件         |        ⚠️ 社区脚本        |          ❌ _不支持_          |
| **媒体与用户评分**                |                           ✅ **内置（OpenCritic 与 Steam）**                           |        🔌 需要插件         |        ❌ _不支持_        |          ❌ _不支持_          |
| _奖杯与成就_                      |                                                                                        |                            |                           |                               |
| **统一成就中心**                  |                              ✅ **内置（全球成就殿堂）**                               |        🔌 需要插件         |        ❌ _不支持_        |          ❌ _不支持_          |
| **RetroAchievements 集成**        |                            ✅ **内置（主机奖杯与稀有度）**                             |        ❌ _不支持_         |        ❌ _不支持_        |          ❌ _不支持_          |
| **跨商店成就切换**                |                              ✅ **内置（按平台标签页）**                               |        ❌ _不支持_         |        ❌ _不支持_        |          ❌ _不支持_          |
| _进阶功能_                        |                                                                                        |                            |                           |                               |
| **双重启动 / 多操作运行**         |                                ✅ **内置（操作菜单）**                                 |    ✅ 内置（运行操作）     |       ✅ 运行器参数       |     ⚠️ 基础备用可执行文件     |
| **原生桌面手柄导航**              |   ✅ **内置（二维空间与区域导航、自动按键图标、虚拟键盘、文件浏览器与按键重映射）**    |       ⚠️ 仅全屏模式        |        ❌ _不支持_        |        ✅ 内置手柄 UI         |
| **全屏主机模式（电视与超宽屏）**  | ✅ **内置（`F12` 切换、启动视频、本地用户、横向轮播 + 2:3 网格、主机主题与电源菜单）** |   ✅ 内置（仅 Windows）    |        ❌ _不支持_        |          ❌ _不支持_          |
| **应用内更新说明与新闻**          |                                      ✅ **内置**                                       |        🔌 需要插件         |        ❌ _不支持_        |          ❌ _不支持_          |
| **低干扰后台游戏库同步**          |                 ✅ **内置（启动时及多设备定期同步，游戏运行时暂停）**                  |     🔌 需要插件 / 脚本     |        ❌ 手动刷新        |        ⚠️ 手动商店刷新        |

### 🧭 如何选择？

- 如果你只在 Windows 上玩游戏，喜欢深度 XAML 主题脚本，并享受用大量社区扩展打造个性化游戏库，选择 **Playnite**。
- 如果你主要在 Linux 上玩游戏，最看重低层 Wine 前缀定制、手动 DLL 覆盖、复古安装脚本和复杂兼容性调优，选择 **Lutris**。
- 如果你需要专门在 Linux 或 macOS 上下载、更新和管理 Epic Games、GOG、Amazon Prime 游戏库，选择 **Heroic Games Launcher**。
- 如果你希望在 Windows 和 Linux 上获得**快速、统一且视觉出色的游戏管理中心**，开箱即用即可使用动态封面、预告片、统一成就、HowLongToBeat 和跨平台游戏合并，选择 **aioNite**。

---

## 🐧 跨平台与 Linux 优势

aioNite 基于 **Tauri v2** 构建，使用系统 WebView 承载 React 前端，并由 **Rust** 直接处理游戏库、扫描、同步、启动和后台任务：

- **轻量桌面运行时**：使用 WebView2、WKWebView 或 WebKitGTK，不捆绑独立的 Chromium / Node.js 运行时。
- **动态视频与 artwork**：支持播放动态 WebM、WebP、APNG 和 MP4 封面，具体编解码能力取决于系统 WebView。
- **原生 Wayland 与 X11 兼容**：可在 Arch、Ubuntu、Fedora、Nobara 和 SteamOS 上运行。
- **独立 Linux 游戏执行**：通过 Wine 或 Proton 直接运行 Windows（`.exe`）游戏，支持独立游戏前缀、DXVK/VKD3D 转换、可选 Feral GameMode（`gamemoderun`）和 MangoHud 覆盖层，无需 Lutris 或 Heroic 等外部前端。
- **无缝 Steam Deck 体验**：可同时适配高 DPI 桌面显示器与便携掌机屏幕。
- **尊重用户隐私**：完全离线优先，游戏库数据库（`SQLite`）仅保存在本机，零遥测、零追踪、无强制账户要求。

---

## 🔄 从 Playnite 迁移

更换游戏库管理器不应意味着失去多年积累的游玩时长、自定义标签和精选 artwork。

aioNite 提供 **一键 Playnite 备份导入器**：

1. 导入 Playnite 的最新备份文件。
2. aioNite 解析分类、完成状态、游玩时长记录和 artwork 链接。
3. 无需复杂配置，即可在 Windows 或原生 Linux 上使用完整游戏库。

---

## ☁️ 跨设备云同步与零停机备份

aioNite 从设计之初就重视用户数据主权和隐私：

### 🔄 多主离线优先云同步

- **不绑定专有云服务**：使用自己的云文件夹（OneDrive、Syncthing、Dropbox、Google Drive、Nextcloud 或局域网 NAS），在桌面 PC、Steam Deck 和掌机之间同步。
- **避免 SQLite 文件损坏**：不直接通过云盘同步原始数据库文件。每台设备仅通过原子临时写入方式写入自己的状态文件（`devices/<device_id>.json`）。
- **PN-Counter 游玩时长与单调最后游玩时间 CRDT**：将每次会话时长记录为各设备单调递增的映射，并以单调方式合并不同格式的 `last_played` 日期。即使设备未连接第三方商店客户端，也能保留准确的游玩历史。
- **两遍墓碑传播与人工元数据 LWW**：删除操作可干净地传播到其他设备；完成状态（`Beaten`、`Auto Story Beaten`）、收藏、评分、标签和备注优先于未经人工整理的本地扫描结果。
- **主题、插件与便携设置同步**：自动打包并同步已安装的自定义 `.zip` 主题和插件、启用状态、扩展设置及可移植 UI / 应用偏好设置（包括可选启用的元数据 API 密钥）。
- **内容寻址 artwork 同步**：本地自定义 artwork 通过 SHA-256 去重和哈希，使用 `custom://<sha256>.<ext>` 标识，让设备组内每台设备共享素材时无需重复传输。
- **物理与逻辑隔离**：商店 OAuth 登录信息、实际安装目录、可执行文件路径和各设备自定义存档路径严格保留在本机。
- **跨系统存档发现与版本化云存档**：自动检测 Windows、Linux XDG、Steam `userdata` / Proton `compatdata`、aioNite Wine 前缀及已配置模拟器的存档与配置目录，并支持缓存 PCGamingWiki 查询和手动多目录路由。按游戏启用后，会在启动和退出时推送经过 SHA-256 去重的 `.zip` 快照、保留最新 `X` 个版本、启动前检查其他设备的新存档，并在恢复前创建本地安全备份。

### 🛡️ 实时快照与便携备份包

- **实时 `VACUUM INTO` 快照**：创建一致的零停机数据库快照，支持配置轮换周期和保留数量。
- **便携 `.openplaybackup` 备份包**：将整个游戏收藏（包括自定义配置和成就历史）导出或导入为单个便携 zip 归档。

---

## 🏗️ 架构与技术栈

```mermaid
graph TD
    UI[前端：React 19 + TypeScript + Tailwind CSS]
    SHELL[桌面外壳：Tauri v2 + 系统 WebView]
    CORE[Rust 应用核心：Tauri Commands]
    DB[(SQLite：本地存储)]
    EXT[外部 API 与扫描器：Steam / Epic / GOG / Xbox / Battle.net / EA / Ubisoft / Riot / Amazon / Google Play / Roblox / RetroAchievements / IGDB / SteamGridDB / HLTB]
    PROC[操作系统进程生命周期监控]

    UI <-->|Tauri IPC| SHELL
    SHELL --> CORE
    CORE <--> DB
    CORE <--> EXT
    CORE <--> PROC
```

- **运行时与桌面外壳**：[Tauri v2](https://v2.tauri.app/)，使用系统 WebView，并通过 Tauri IPC 调用 Rust 命令；本地媒体通过 Tauri Asset Protocol 访问。
- **应用核心**：[Rust](https://www.rust-lang.org/)，直接负责多商店扫描、Multi-Leader CRDT 云同步、SHA-256 去重存档、模拟器引擎和后台任务。
- **数据库**：通过 `rusqlite` 嵌入本地 SQLite，采用离线优先索引。
- **前端框架**：[React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)。
- **样式系统**：[Tailwind CSS v4](https://tailwindcss.com/)，支持解耦自定义主题和防软锁保护机制。
- **媒体管线**：通过系统 WebView 播放视频与动画，支持 WebM、WebP、APNG 和 YouTube 预告片。

---

## 📥 下载与安装

从 **[GitHub Releases](https://github.com/bafenbao/aionite/releases/latest)** 下载最新版本：

- **Windows**：运行 Tauri 生成的 NSIS 安装程序。
- **Linux**：运行 Tauri 生成的 `.AppImage`，或安装 `.deb` 包。

> 实际发布文件名请以对应版本页面中的附件为准。

---

## 🛠️ 从源码构建（开发）

### 环境要求

请确保已安装：

- **Node.js**（建议 v20+）与 `npm`
- **Rust 与 Cargo**（[rustup.rs](https://rustup.rs/)）
- **Windows**：[Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) 与 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)
- **Linux**：标准构建工具（`build-essential`、`curl`、`wget`、`file`、`libssl-dev`），以及 Tauri 所需的 `libwebkit2gtk-4.1-dev`、`libgtk-3-dev` 和 `libayatana-appindicator3-dev`

### 配置与运行

1. **克隆仓库：**

   ```bash
   git clone https://github.com/bafenbao/aionite.git
   cd aionite
   ```

2. **安装前端依赖：**

   ```bash
   npm install
   ```

3. **启动开发模式（Vite + Tauri v2）：**

   ```bash
   npm run dev
   ```

4. **构建生产版本与 Tauri 安装包：**
   ```bash
   npm run build:all
   ```

---

## 📜 许可证与开源理念

aioNite 以自由开源软件形式发布，采用 **[GNU General Public License v3.0（GPLv3）](./LICENSE)**。

### 关于分叉与贡献：

- **扩展与主题**：我们鼓励社区成员创建自定义主题、扩展和集成。请查看 **[主题创建指南](./docs/THEMES.md)** 和 **[插件创建指南](./docs/PLUGINS.md)**，其中包含入门模板。
- **Copyleft 保护**：GPLv3 保证 aioNite 及其衍生作品**持续保持开源和免费**。
- **禁止商业闭源占用**：不得将 aioNite 闭源、换名后作为自己的闭源产品销售或再分发。
- **分叉**：欢迎为修复严重问题、改善无障碍体验或向社区上游贡献而创建的合理分叉。

---

<div align="center">
  <sub>为热爱游戏收藏的玩家用心打造。</sub>
</div>
