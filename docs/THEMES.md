# 🎨 aioNite — 主题创建与自定义指南

欢迎阅读 aioNite 官方主题指南！本文档介绍如何为 **aioNite** 创建、自定义、打包和分发主题。

---

## 1. 概述与理念

在 aioNite 中，**主题控制应用的呈现方式、样式和视觉结构**。

借助主题，你可以充分发挥创意：
- **颜色**：覆盖配色方案、背景色、边框、渐变和交互发光效果。
- **移动与重新排列**：使用现代 CSS Flexbox 和 Grid 布局调整 UI 元素位置。
- **尺寸**：修改卡片比例、侧边栏尺寸、圆角和字体大小。
- **创建与装饰**：加入自定义装饰 artwork、背景叠加层、环境特效或扫描线。
- **移除与隐藏**：隐藏不需要显示的元素，打造极简、无干扰的界面。

主题完全安全、声明式、支持热重载，并可通过单个 `.zip` 文件直接导入 aioNite。

---

## 2. 主题包文件结构

主题包是一个目录（或压缩后的 `.zip` 归档），至少应包含：

```text
my-cool-theme/
├── theme.json                          # 主题元数据与自定义设置架构（必需）
├── theme.css                           # 自定义 CSS 样式表（必需）
├── icon.svg (或 .png / .jpg / .gif)   # 在 aioNite 主题管理器中显示的图标（必需）
├── screenshot_1.gif (或 .png / .jpg)   # 预览截图 1（必需）
├── screenshot_2.jpg (或 .png / .webp)  # 预览截图 2（必需）
└── screenshot_3.png (或 .jpg / .svg)   # 预览截图 3（必需）
```

> [!IMPORTANT]
> **严格校验规则：**
> 1. **`icon` 必填**：必须提供图标文件，支持 `.svg`、`.png`、`.jpg`、`.jpeg`、`.webp` 或 `.gif`，并在 `theme.json` 中引用。
> 2. **至少 3 张截图**：aioNite 展示轮播严格要求**至少 3 张高质量截图或动态 GIF**，支持 `.gif`、`.png`、`.jpg`、`.jpeg`、`.webp` 或 `.svg`。动态 `.gif` 截图可用于制作动态展示预览。
> 3. **唯一 ID**：`id` 只能使用小写字母、数字、连字符或下划线，例如 `nord-frost`、`cyberpunk-neon`。

---

## 3. `theme.json` 清单规范

以下是带完整示例的 `theme.json` 参考：

```json
{
  "id": "nord-frost",
  "name": "Nord Frost",
  "version": "1.0.0",
  "author": "Arctic Dev",
  "description": "清爽的北极蓝配色，搭配柔和边框与玻璃卡片光效。",
  "icon": "icon.svg",
  "screenshots": [
    "screenshot_1.png",
    "screenshot_2.png",
    "screenshot_3.png"
  ],
  "css": "theme.css",
  "colors": {
    "accent": "#88c0d0",
    "panel_tint": "#2e3440",
    "background": "#242933"
  },
  "settings": [
    {
      "id": "card_border_radius",
      "label": "游戏卡片圆角",
      "type": "select",
      "options": ["利落（8px）", "圆润（16px）", "超圆润（24px）"],
      "default": "圆润（16px）"
    },
    {
      "id": "enable_card_glow",
      "label": "卡片悬停光效",
      "type": "boolean",
      "default": true
    },
    {
      "id": "glass_intensity",
      "label": "磨砂玻璃模糊",
      "type": "select",
      "options": ["轻微（12px）", "标准（24px）", "强烈（48px）"],
      "default": "标准（24px）"
    },
    {
      "id": "custom_accent_override",
      "label": "自定义强调色",
      "type": "color",
      "default": "#88c0d0"
    }
  ]
}
```

### 清单字段说明：
| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :---: | :--- |
| `id` | String | **是** | 唯一标识符，只能使用小写字母、数字、连字符和下划线。保留的内置 ID：`default`、`console-default`。 |
| `name` | String | **是** | 在 aioNite 中显示的主题名称。 |
| `version` | String | **是** | SemVer 版本字符串，例如 `1.0.0`、`1.2.1`。 |
| `author` | String | **是** | 开发者或社区名称。 |
| `description` | String | **是** | 主题风格与功能简介。 |
| `mode` | String | 否 | 目标界面模式：`"desktop"`（省略时默认）或用于全屏主机主题的 `"console"`。 |
| `icon` | String | **是** | 图标文件的相对路径，支持 SVG、PNG 或 JPG。 |
| `screenshots` | Array | **是** | 图片相对路径数组，**至少包含 3 项**。 |
| `css` | String | 否 | 样式表文件名，默认为 `"theme.css"`。 |
| `colors` | Object | 否 | 颜色覆盖键值映射，例如 `accent`、`panel_tint`、`background`。 |
| `settings` | Array | 否 | 声明式应用内配置项。 |

---

## 4. 应用内用户设置（`settings`）

aioNite 允许主题作者直接在 `theme.json` 中声明可配置项。用户在 aioNite 主题管理器中点击 **“主题设置”** 后，应用会自动生成包含开关、滑块、颜色选择器和下拉菜单的配置界面。

支持的设置类型：
- `boolean`：开关，例如 `true` / `false`。
- `select`：分段选择或下拉菜单，需要提供 `options` 数组。
- `color`：交互式十六进制颜色选择器。
- `number`：数字输入框或滑块，支持 `min`、`max`、`step`。
- `text`：文本输入框。

### 设置如何映射到 CSS：
用户修改设置后，aioNite 会自动将其暴露为根 CSS 变量：

```css
/* 由 aioNite 自动生成 */
:root {
  --theme-opt-enable_card_glow: 1; /* 或 0 */
  --theme-opt-custom_accent_override: #88c0d0;
  --theme-card-radius: 16px;
  --theme-glass-blur: 24px;
}
```

你可以在 `theme.css` 中引用这些变量：

```css
.my-card {
  border-radius: var(--theme-card-radius, 16px);
  filter: blur(var(--theme-glass-blur, 24px));
}
```

---

## 5. 编写 `theme.css`

主题启用时，aioNite 会在根 HTML 标签上设置属性：
`[data-theme-id="<your-theme-id>"]`

### 可覆盖的内置 CSS 变量：
```css
[data-theme-id="nord-frost"] {
  /* 主要强调色与色调 */
  --app-accent-color: #88c0d0;
  --accent: #88c0d0;
  --app-panel-tint: #2e3440;

  /* 卡片几何与间距 */
  --theme-card-radius: 16px;
  --theme-surface-glow: rgba(136, 192, 208, 0.25);
}
```

### 移动和重新排列 UI 元素：
可使用现代 CSS Grid 和 Flexbox 排序调整元素位置：

```css
/* 将游戏详情操作栏移到顶部 */
[data-theme-id="nord-frost"] .game-details-header {
  display: flex;
  flex-direction: column-reverse;
}

/* 交换分栏视图中的左右顺序 */
[data-theme-id="nord-frost"] .openplay-split-container {
  flex-direction: row-reverse;
}
```

### 语义化 UI 区域选择器（`data-theme-part`）：
aioNite 提供语义化数据属性，让主题可以针对特定区域进行定制，避免依赖容易变化的 class：

| 选择器 | 目标区域 |
| :--- | :--- |
| `[data-theme-part="modal-backdrop"]` | 所有打开的对话框和模态框的背景遮罩。 |
| `[data-theme-part="modal-container"]` | 模态窗口容器卡片。 |
| `[data-theme-part="settings-modal"]` | 设置对话框遮罩。 |
| `[data-theme-part="themes-modal"]` | 主题管理对话框遮罩。 |
| `[data-theme-part="plugins-modal"]` | 插件管理对话框遮罩。 |
| `[data-theme-part="library-manager-modal"]` | 游戏库管理对话框遮罩。 |
| `[data-theme-part="edit-game-modal"]` | 编辑游戏元数据对话框遮罩。 |
| `[data-theme-part="sidebar"]` | 滑动导航侧边栏抽屉。 |
| `[data-theme-part="game-card"]` | 网格中的单张游戏海报卡片。 |

### 主机模式选择器（`mode: "console"` 与 `data-console-part`）：
主机主题需在 `theme.json` 中设置 `"mode": "console"`，随后会自动出现在主题管理器的 **主机** 标签页中。主机模式启用时，aioNite 会在 `<html>` 上设置 `[data-theme-mode="console"]` 和 `[data-theme-id="<your-theme-id>"]`，同时提供 `--console-accent`、`--console-bg-dim`、`--console-bg-blur`、`--console-safe-width`、`--console-card-width`、`--console-card-radius` 和 `--console-selection-glow` 等 CSS 变量。

| 选择器 | 目标区域 |
| :--- | :--- |
| `[data-console-part="root"]` | 全屏主机模式主容器。 |
| `[data-console-part="splash"]` | 启动画面容器。 |
| `[data-console-part="profile-screen"]` | 本地用户选择（“谁来玩？”）界面。 |
| `[data-console-part="hero-backdrop"]` | 全幅、边缘到边缘的英雄 artwork 背景层。 |
| `[data-console-part="top-bar"]` | 悬浮顶部状态栏，包括用户徽章、筛选预设、时钟和菜单。 |
| `[data-console-part="hero-stage"]` | 上部英雄 Logo、元数据标签和快捷操作区域。 |
| `[data-console-part="carousel"]` | 横向 2:3 封面带状区域。 |
| `[data-console-part="grid"]` | 扩展的全屏 2:3 封面网格容器。 |
| `[data-console-part="card"]` | 单张 2:3 游戏海报卡片，聚焦时带 `[data-selected="true"]`。 |
| `[data-console-part="details"]` | 电影感全屏游戏详情界面。 |
| `[data-console-part="system-menu"]` | 滑入式主机系统菜单（`Start` 覆盖层）。 |
| `[data-console-part="hud"]` | 底部居中的主机按键提示栏。 |

自定义示例：

```css
/* 自定义模态框玻璃边框和背景光晕 */
[data-theme-id="nord-frost"] [data-theme-part="modal-container"] {
  border: 1px solid rgba(136, 192, 208, 0.3) !important;
  box-shadow: 0 25px 80px rgba(0, 0, 0, 0.9), 0 0 30px rgba(136, 192, 208, 0.15) !important;
}
```

### 隐藏元素：
```css
/* 隐藏游戏数量徽章，打造超极简界面 */
[data-theme-id="nord-frost"] .theme-game-counter {
  display: none !important;
}
```

---

## 6. 打包与分发主题

1. 将 `theme.json`、`theme.css`、`icon.svg` 和 3 张截图放入同一个文件夹。
2. 选中文件夹内的全部文件（或右键文件夹本身），选择 **压缩为 ZIP 文件**。
3. 为 zip 文件命名，例如 `nord-frost-v1.0.0.zip`。
4. 在 aioNite 中：
   - 打开 **侧边栏**。
   - 点击 **主题**。
   - 点击 **导入主题（.zip）**，选择归档文件。
   - aioNite 会校验主题包并解压到 `%APPDATA%/OpenPlay/themes/<id>/`，随后立即显示在主题画廊中。

---

## 7. 故障排查与校验常见问题

**问：为什么主题导入失败？**
- 检查 `screenshots` 是否至少包含 3 项，并确认 zip 内存在全部 3 个文件。
- 检查是否指定 `icon`，并确认图标文件存在。
- 确保 `theme.json` 是有效 JSON，不能包含尾随逗号。

**问：可以更新已经安装的主题吗？**
- 可以！导入具有相同 `id` 的 zip 时，aioNite 会替换主题文件，同时保留用户的应用内自定义配置。
