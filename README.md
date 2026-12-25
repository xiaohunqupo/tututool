# tututool

<p align="center">
  <img src="src/assets/brand/original/title-en.png" alt="tututool" height="64" />
</p>

<p align="center">
  <strong>tututool</strong> — a pure-frontend image preview, editor, and format converter.<br />
  Use it as a standalone site, a Vue 3 page library, or an iframe embed.
</p>

<p align="center">
  <a href="./README.zh-CN.md">中文文档</a>
  ·
  <a href="./LICENSE">License (MIT OR MulanPSL-2.0)</a>
</p>

## Features

- **Preview** — open, print, convert, compress, copy, delete, zoom, fullscreen. In-page **Convert format** / **Compress** open a dialog; `#/convert` is the standalone convert/compress page for embedding
- **Edit** — common shortcuts, adjust (crop / flip / rotate / resize), add (select / cut / brushes / shapes / stickers), filters, color, remove (background / watermark). Panel **Apply** commits the current tool and stays on it; switching tools also applies
- **Compose** — PDF / Word / PPT share one layout workspace (source list, template/free stitch, paper, watermark, image / mixed / text export, local OCR). Add / filter / color edits go on a per-page or all-pages stack and are replayed on page switch and export
- **Convert extras** — Excel, extract text, extract ID/card, scan look
- **History & session** — undo / redo; standalone refresh restores the last draft (not in embed mode)
- **Formats** — open HEIC / TIFF / AVIF / GIF / APNG / BMP / ICO / SVG; export PNG / JPG / WebP / AVIF / GIF / APNG / BMP / TIFF / ICO; edit animated GIF/APNG frames
- **Theming** — light / dark, Chinese / English
- **Embeddable** — Vue component or iframe

## Tech Stack

Vue 3 · Vite · TDesign Vue Next · Fabric.js 7 · Pinia · Vue Router · pdf-lib · docx · pptxgenjs · tesseract.js · OpenCV.js · heic2any · utif2 · gifenc · gifuct-js · upng-js

OCR, tessdata, and CJK PDF fonts are served from `public/` with **relative** URLs (default base `./`). The npm package copies `fonts/`, `tessdata/`, and `tesseract/` into `dist-lib/`. A host can set the asset root with the `assetBase` prop or `setPublicAssetBase('/your/static/root/')` if those files are not next to the page. The official library ships only open-source fonts; embedding licensed system or user-supplied fonts is the user's responsibility.

## Getting Started

### Requirements

- Node.js 20+
- npm (or a compatible package manager)

### Install

```bash
npm install
```

### Develop

```bash
npm run dev
```

### Build

```bash
# Standalone app / GitHub Pages
npm run build

# Embeddable page library
npm run build:lib
```

GitHub Pages `base` is controlled by `VITE_BASE` (the deploy Action sets `/<repo>/` automatically). Local Pages preview:

```bash
VITE_BASE=/tututool/ npm run build
npm run preview
```

## Usage

### As a Vue 3 component

Peer dependencies: `vue`, `pinia`, `tdesign-vue-next`, `fabric`.

```ts
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { WorkspacePage } from 'tututool'
// Host owns a single TDesign stylesheet; tututool/style.css does not ship a second copy (§D)
import 'tdesign-vue-next/es/style/index.css'
import 'tututool/style.css'

const app = createApp(WorkspacePage, {
  embedded: true,
  theme: 'dark',
})
app.use(createPinia())
app.mount('#app')
```

Embed theme rules (see [docs/需求规定.md](./docs/需求规定.md) §D):

- Theme via `--td-*` / `--tt-*` only — do not restyle `.t-*` classes or change the `.t-` prefix
- Share one `tdesign-vue-next`; do not bundle a second TDesign CSS
- Host shell CSS must use business classes, not naked tag selectors into `.tt-page`
- With `embedded: true`, `theme-mode` is applied on the island root only (not host `<html>`)

#### Props

| Prop | Type | Description |
|------|------|-------------|
| `theme` | `'light' \| 'dark' \| 'system'` | Color scheme |
| `initialFile` | `File \| string \| null` | Local file or image URL |
| `embedded` | `boolean` | Hide brand chrome; scope theme to `.tt-page` |
| `assetBase` | `string \| null` | Directory for `fonts/`, `tessdata/`, `tesseract/`. Default `./` |

#### Events

`ready` · `saved` · `close` · `error`

Also exported: `ConvertPage`, `useThemeStore`, `useLocaleStore`, `setPublicAssetBase`, `getPublicAssetBase`, and related workspace stores.

### Via iframe

```html
<iframe
  src="https://<user>.github.io/tututool/#/?theme=dark&embedded=1"
  style="width:100%;height:100%;border:0"
  allow="clipboard-write"
></iframe>
```

Convert / compress page:

```text
#/convert?intent=compress&theme=light&embedded=1
```

> Bidirectional `postMessage` image transfer is planned; for now open the page and pick a local image.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server |
| `npm run build` | Typecheck + build the SPA |
| `npm run build:lib` | Typecheck + build the library |
| `npm run preview` | Preview the SPA build |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run bake:filter-previews` | Bake filter preset thumbnails |
| `npm run test:unit` | Node unit tests |
| `npm run test:e2e` | Playwright e2e (crop/rotate matrix + image formats) |
| `npm run test` | Unit tests, then e2e |

Format open/save manual checklist: [docs/格式测试流程.md](./docs/格式测试流程.md).  
Product behavior: [docs/需求规定.md](./docs/需求规定.md).  
Product roadmap: [docs/路线图.md](./docs/路线图.md).

## Project Layout

```text
src/
  app/           # SPA entry & router
  pages/         # Workspace / Convert pages
  components/    # Editor, chrome, dialogs
  composables/   # Fabric canvas, i18n helpers
  stores/        # Pinia stores
  assets/brand/  # Logo & title artwork
  lib/           # Library entry
```

## Contributing

Issues and pull requests are welcome.

1. Fork the repo and create a feature branch
2. Run `npm install` and `npm run dev`
3. Keep changes focused; run `npm run lint` before opening a PR

## License

This project is dual-licensed under:

- [MIT License](./LICENSE-MIT)
- [Mulan Permissive Software License, Version 2 (MulanPSL-2.0)](./LICENSE-MulanPSL-2.0)

You may choose either license. See [LICENSE](./LICENSE) for details.

SPDX-License-Identifier: `MIT OR MulanPSL-2.0`
