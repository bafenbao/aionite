# 🧩 aioNite — 插件（扩展）创建与开发指南

欢迎阅读 aioNite 官方插件指南！本文档介绍如何为 **aioNite** 开发、测试、打包和分发具有实际功能的扩展与集成。

---

## 1. 概述与范围

**主题负责 aioNite 的视觉呈现和布局，插件（扩展）则用于新增或改变应用功能。**

aioNite 插件的常见用途包括：
- **第三方商店集成**：从新兴平台、启动器或模拟器导入游戏库和游玩时长。
- **元数据与 artwork 提供方**：从外部 API 获取元数据、简介、评分、评论或自定义 artwork。
- **游戏生命周期自动化**：在游戏启动或退出时执行操作，例如 Discord Rich Presence、存档备份和游玩时长同步。
- **自定义游戏操作**：添加右键菜单操作，例如“打开 Mod 目录”或“查看 PCGamingWiki”。
- **后台服务**：提供独立监控、云同步钩子或通知服务。

---

## 2. 插件包文件结构

插件包是一个目录（或压缩后的 `.zip` 归档），至少应包含：

```text
my-plugin/
├── plugin.json         # 插件清单与设置架构（必需）
├── index.js            # 主 JavaScript 入口文件（必需）
├── icon.svg (或 .png)  # 在 aioNite 插件管理器中显示的图标（必需）
└── preview.png         # 可选截图或预览图（建议提供）
```

> [!IMPORTANT]
> **严格校验规则：**
> 1. **`icon` 必填**：必须提供图标文件（例如 `icon.svg` 或 `icon.png`），并在 `plugin.json` 中引用。
> 2. **`entry` 必填**：必须指定入口文件（通常为 `index.js`），且文件必须存在。
> 3. **唯一 ID**：`id` 只能使用小写字母、数字、连字符或下划线，例如 `discord-rich-presence`、`local-achievements`。

---

## 3. `plugin.json` 清单规范

以下是完整的 `plugin.json` 参考示例：

```json
{
  "id": "discord-rich-presence",
  "name": "Discord Rich Presence",
  "version": "1.0.0",
  "author": "aioNite 社区",
  "description": "在 Discord 上显示当前游戏、已游玩时长和封面。",
  "icon": "icon.svg",
  "screenshots": ["preview.png"],
  "entry": "index.js",
  "permissions": [
    "game:read",
    "game:launch",
    "notifications",
    "network:fetch"
  ],
  "settings": [
    {
      "id": "show_elapsed_time",
      "label": "显示已游玩时长",
      "type": "boolean",
      "default": true
    },
    {
      "id": "presence_detail_level",
      "label": "状态详细程度",
      "type": "select",
      "options": ["仅游戏名称", "游戏名称 + 平台", "完整信息"],
      "default": "完整信息"
    },
    {
      "id": "client_id_override",
      "label": "自定义 Discord 应用 Client ID",
      "type": "string",
      "placeholder": "默认应用 ID...",
      "default": ""
    }
  ]
}
```

### 清单字段说明：
| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `id` | String | **是** | 唯一标识符，只能使用小写字母、数字、连字符和下划线。 |
| `name` | String | **是** | 在 aioNite 插件管理器中显示的名称。 |
| `version` | String | **是** | SemVer 版本字符串，例如 `1.0.0`、`1.1.0`。 |
| `author` | String | **是** | 开发者或团队名称。 |
| `description` | String | **是** | 插件功能简介。 |
| `icon` | String | **是** | 图标文件的相对路径，支持 SVG、PNG 或 JPG。 |
| `entry` | String | **是** | 入口脚本的相对路径，例如 `"index.js"`。 |
| `screenshots` | Array | 否 | 可选的预览截图路径数组。 |
| `permissions` | Array | 否 | 插件声明的能力权限列表，便于用户了解风险。 |
| `settings` | Array | 否 | 声明式应用内配置项。 |

---

## 4. 应用内用户设置（`settings`）

插件可在 `plugin.json` 中声明应用内配置项。用户在插件管理器中点击 **“配置”** 后，aioNite 会自动生成简洁的配置界面，无需编辑代码或配置文件。

支持的设置类型：
- `boolean`：开关，例如 `true` / `false`。
- `select`：下拉菜单或分段选择，需要提供 `options` 数组。
- `string`：文本输入框，可提供 `placeholder` 占位提示。
- `number`：数字输入框。

设置会保存在 aioNite 的 SQLite 数据库中，并可供插件读取。

---

## 5. 插件入口（`index.js`）与插件 API

aioNite 加载插件时，会通过 `OpenPlay.registerPlugin` 执行入口脚本：

```javascript
/**
 * aioNite 插件入口示例
 */
(function () {
  if (typeof OpenPlay === 'undefined') return;

  OpenPlay.registerPlugin("my-plugin", (api) => {
    console.log("[MyPlugin] 已初始化！");

    // 1. 向 UI 插槽添加操作，例如 'edit-game:identifiers'
    api.registerAction("edit-game:identifiers", {
      id: "my-custom-action",
      label: "自定义操作",
      icon: "sparkles", // 'sparkles' | 'trophy' | 'bell' | 'folder' | 'refresh'
      title: "悬停提示说明",
      onClick: async ({ game, installDirectory, sourceId, setSourceId, notify }) => {
        notify("已对 " + game.title + " 执行操作");
      }
    });

    // 2. 订阅应用生命周期事件
    api.on("game:launch", async (game) => {
      console.log("游戏已启动：", game.title);
    });

    api.on("game:exit", async ({ game, durationSeconds }) => {
      console.log("游戏已退出：", game.title, "游玩时长：", durationSeconds);
    });

    // 3. 托管轮询，禁用插件时会自动清理
    const timer = api.setInterval(() => {
      // 后台任务
    }, 5000);
  });
})();
```

> `OpenPlay` 是插件 API 的全局对象名称，属于兼容性技术标识，不随产品显示名称变化。

### 可用 `api` 方法：
- `api.registerAction(slotName, actionDefinition)`：向 aioNite UI 插槽添加动态按钮，例如 `"edit-game:identifiers"`。禁用插件时，已添加的操作会实时卸载。
- `api.on(eventName, handler)`：监听生命周期事件（`game:launch`、`game:exit`）。插件卸载时自动取消订阅。
- `api.setInterval(callback, ms)` / `api.clearInterval(id)`：托管定时器，禁用插件时自动清理。
- `api.fs.detectSteamAppId(installDir?, gameTitle?)`：递归扫描游戏目录中的模拟器文件（`steam_emu.ini`、`steam_appid.txt` 等），或按游戏标题搜索 Steam 商店。
- `api.achievements.sync(gameId, appId, installDir)`：将本地模拟器存档与 aioNite 的 SQLite 数据库及数据结构同步。
- `api.achievements.showOverlay(gameTitle, achievement)`：显示透明角落成就覆盖层。
- `api.achievements.showTestOverlay(gameTitle, title, desc)`：触发带音效的测试成就提示覆盖层。

---

## 6. 打包与分发插件

1. 将 `plugin.json`、`index.js`、`icon.svg` 和可选资源放入同一个文件夹。
2. 选中文件夹内的全部文件，压缩为 `.zip` 归档，例如 `discord-rich-presence-v1.0.0.zip`。
3. 在 aioNite 中：
   - 打开 **侧边栏**。
   - 点击 **插件**（位于主题下方）。
   - 点击 **导入插件（.zip）**，选择归档文件。
   - aioNite 会将插件解压到 `%APPDATA%/OpenPlay/plugins/<id>/`，完成校验后立即启用。

---

## 7. 安全与隔离保障

aioNite 使用 React Error Boundary 包裹插件执行过程。即使插件抛出未处理异常或发生错误，也不会导致 aioNite 崩溃或白屏。用户可在插件管理器中一键禁用或卸载插件。

---

## 8. 内置原生插件：本地 Steam 成就监视器（`openplay-local-achievements`）

aioNite 默认预装并启用 **本地 Steam 成就监视器**：

- **标识符**：`openplay-local-achievements`
- **用途**：让未通过商店客户端安装的游戏（无 DRM 版本、本地独立安装，以及 Goldberg、CODEX、Rune、SmartSteamEmu 等场景模拟器）也能记录真实 Steam 成就。
- **功能**：
  - **非侵入式文件监视**：监视本地模拟器存档文件（例如 `%APPDATA%/Goldberg SteamEmu Saves/`、`%PUBLIC%/Documents/Steam/CODEX/`），不注入内存，也不会触发杀毒软件告警。
  - **Steam 风格角落覆盖层**：通过专用透明桌面覆盖层显示高清徽章、名称、描述、稀有度百分比和提示音。
  - **历史成就补录**：自动发现并记录以往游玩会话中已解锁的成就。
  - **成就猎人中心集成**：立即更新 aioNite 中的玩家等级、稀有度评分和游戏完成状态。
- **设置**：
  - 启用角落覆盖层（开关）
  - 播放通知提示音（开关）
  - 显示时长（秒）
  - 启动时扫描已有存档（开关）
