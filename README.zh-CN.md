# 图图兔 / tututool

<p align="center">
  <img src="src/assets/brand/original/title-zh.png" alt="图图兔" height="72" />
</p>

<p align="center">
  纯前端图片预览、编辑与格式转换页面库。<br />
  可独立部署，也可作为 Vue 3 页面组件或 iframe 嵌入其它应用。
</p>

<p align="center">
  <a href="./README.md">English</a>
  ·
  <a href="./LICENSE">许可证（MIT 或 木兰宽松许可证第2版）</a>
</p>

## 功能

- **预览** — 打开、打印、转换、压缩、复制、删除、缩放、全屏
- **编辑** — 常用、调整（裁剪 / 翻转 / 旋转 / 尺寸）、添加（文字 / 形状 / 绘制 / 图标）、滤镜、色彩、移除
- **历史** — 撤销 / 重做；打开 HEIC / TIFF / AVIF / GIF / APNG / BMP / ICO / SVG；导出 PNG / JPG / WebP / AVIF / GIF / APNG / BMP / TIFF / ICO；编辑 GIF/APNG 多帧
- **外观** — 浅色 / 深色，中文 / English
- **嵌入** — Vue 组件或 iframe

## 技术栈

Vue 3 · Vite · TDesign Vue Next · Fabric.js · Pinia · Vue Router · heic2any · utif2 · gifenc · gifuct-js · upng-js

## 快速开始

### 环境要求

- Node.js 20+
- npm（或兼容的包管理器）

### 安装

```bash
npm install
```

### 开发

```bash
npm run dev
```

### 构建

```bash
# 独立站 / GitHub Pages
npm run build

# 可嵌入的页面库
npm run build:lib
```

GitHub Pages 的 `base` 通过 `VITE_BASE` 控制（部署 Action 会自动设为 `/<repo>/`）。本地预览 Pages 产物：

```bash
VITE_BASE=/tututool/ npm run build
npm run preview
```

## 使用方式

### 作为 Vue 3 组件

Peer 依赖：`vue`、`pinia`、`tdesign-vue-next`、`fabric`。

```ts
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { WorkspacePage } from 'tututool'
// 宿主只挂一份 TDesign 样式；tututool/style.css 不含第二份（§D）
import 'tdesign-vue-next/es/style/index.css'
import 'tututool/style.css'

const app = createApp(WorkspacePage, {
  embedded: true,
  theme: 'dark',
})
app.use(createPinia())
app.mount('#app')
```

嵌入主题约束（详见 [docs/需求规定.md](./docs/需求规定.md) §D）：

- 换肤只改 `--td-*` / `--tt-*`，不要改 `.t-*` 组件类或 `.t-` 前缀
- 宿主与本库共用单份 `tdesign-vue-next`；不要再打进第二份 TDesign CSS
- 宿主业务样式只挂壳 class，禁止裸标签选择器渗入 `.tt-page`
- `embedded: true` 时 `theme-mode` 只打在岛根，不改宿主 `<html>`

#### Props

| Prop | 类型 | 说明 |
|------|------|------|
| `theme` | `'light' \| 'dark' \| 'system'` | 配色 |
| `initialFile` | `File \| string \| null` | 本地文件或图片 URL |
| `embedded` | `boolean` | 嵌入模式（精简品牌区；主题隔离到 `.tt-page`） |

#### 事件

`ready` · `saved` · `close` · `error`

同时导出：`ConvertPage`、`useThemeStore`、`useLocaleStore` 及相关 workspace store。

### 通过 iframe 嵌入

```html
<iframe
  src="https://<user>.github.io/tututool/#/?theme=dark&embedded=1"
  style="width:100%;height:100%;border:0"
  allow="clipboard-write"
></iframe>
```

转换 / 压缩页：

```text
#/convert?intent=compress&theme=light&embedded=1
```

> 双向 `postMessage` 传图协议预留后续；当前可打开页面后本地选择图片。

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Vite 开发服务 |
| `npm run build` | 类型检查 + 构建 SPA |
| `npm run build:lib` | 类型检查 + 构建页面库 |
| `npm run preview` | 预览 SPA 构建产物 |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run test:e2e` | Playwright e2e（裁剪/旋转矩阵 + 图片格式） |

打开/保存格式手工清单见 [docs/格式测试流程.md](./docs/格式测试流程.md)。  
产品版本规划见 [docs/路线图.md](./docs/路线图.md)。

## 目录结构

```text
src/
  app/           # SPA 入口与路由
  pages/         # 工作区 / 转换页
  components/    # 编辑器、顶栏、弹层
  composables/   # Fabric 画布、i18n 等
  stores/        # Pinia
  assets/brand/  # 品牌图标与标题图
  lib/           # 库入口
```

## 参与贡献

欢迎提交 Issue 与 Pull Request。

1. Fork 仓库并创建功能分支
2. 执行 `npm install` 与 `npm run dev`
3. 保持改动聚焦，提交 PR 前运行 `npm run lint`

## 许可证

本项目采用双重授权，你可以任选其一：

- [MIT License](./LICENSE-MIT)
- [木兰宽松许可证，第2版（MulanPSL-2.0）](./LICENSE-MulanPSL-2.0)

详见 [LICENSE](./LICENSE)。

SPDX-License-Identifier: `MIT OR MulanPSL-2.0`
