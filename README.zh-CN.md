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

- **预览** — 打开、打印、转换、压缩、复制、删除、缩放、全屏。顶栏「转换格式 / 压缩」打开就地弹层；`#/convert` 是可嵌入的独立转换/压缩页
- **编辑** — 常用、调整（裁剪 / 翻转 / 旋转 / 尺寸）、添加（选择 / 剪切 / 画笔 / 形状 / 贴图）、滤镜、色彩、移除（背景 / 水印）。面板「应用」提交当前工具并留在本工具；切换工具同样会应用
- **排版导出** — PDF / Word / PPT 共用 compose 工作区（源列表、模板/自由拼接、纸型、水印、图片/图文/文字导出、本地 OCR）。添加 / 滤镜 / 色彩写入当页或全部操作栈，切页与导出时回放合成
- **其它转换** — 转为 Excel、提取纯文字、提取卡证、生成扫描件
- **历史与会话** — 撤销 / 重做；独立站刷新恢复上次草稿（嵌入模式不恢复）
- **格式** — 打开 HEIC / TIFF / AVIF / GIF / APNG / BMP / ICO / SVG；导出 PNG / JPG / WebP / AVIF / GIF / APNG / BMP / TIFF / ICO；编辑 GIF/APNG 多帧
- **外观** — 浅色 / 深色，中文 / English
- **嵌入** — Vue 组件或 iframe

## 技术栈

Vue 3 · Vite · TDesign Vue Next · Fabric.js 7 · Pinia · Vue Router · pdf-lib · docx · pptxgenjs · tesseract.js · OpenCV.js · heic2any · utif2 · gifenc · gifuct-js · upng-js

OCR、tessdata 与 PDF 中文字体放在 `public/`，默认用**相对路径**（基准 `./`）。npm 包会把 `fonts/`、`tessdata/`、`tesseract/` 拷进 `dist-lib/`。若这些文件不在当前页旁边，宿主可用 `assetBase` 属性或 `setPublicAssetBase('/your/static/root/')` 指定基准目录。官方库只携带开源字体；系统字体或用户自备字体的嵌入授权由用户自行负责。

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
| `assetBase` | `string \| null` | `fonts/`、`tessdata/`、`tesseract/` 所在目录。默认 `./` |

#### 事件

`ready` · `saved` · `close` · `error`

同时导出：`ConvertPage`、`useThemeStore`、`useLocaleStore`、`setPublicAssetBase`、`getPublicAssetBase` 及相关 workspace store。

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
| `npm run bake:filter-previews` | 烘焙滤镜预设缩略图 |
| `npm run test:unit` | Node 单元测试 |
| `npm run test:e2e` | Playwright e2e（裁剪/旋转矩阵 + 图片格式） |
| `npm run test` | 先单元测试，再 e2e |

打开/保存格式手工清单见 [docs/格式测试流程.md](./docs/格式测试流程.md)。  
产品行为见 [docs/需求规定.md](./docs/需求规定.md)。  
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
