# Baked filter previews

One WebP per filter preset (`{presetId}.webp`, 256×256), generated from category bases in `../filter-samples` and each preset’s `cssPreview`.

Category bases: `basic` / `film` / `portrait` → `portrait.jpg`; `drawing` / `creative` → `drawing.webp`; `text` → `text.webp`; `landscape` / `food` → matching samples. Text/drawing categories include an Invert preset (not base-image invert).

Regenerate after changing bases or `src/utils/filterPresets.ts`:

```bash
npm run bake:filter-previews
```

Requires Playwright Chromium (`npx playwright install chromium`).
