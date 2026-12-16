/**
 * Bake static filter preview WebPs from category base photos + cssPreview.
 *
 * Usage: node scripts/bake-filter-previews.mjs
 * Requires Playwright browsers: npx playwright install chromium
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const samplesDir = join(root, 'src/assets/filter-samples')
const outDir = join(root, 'src/assets/filter-previews')
const SIZE = 256

const CATEGORY_BASE = {
  landscape: 'landscape.jpg',
  portrait: 'portrait.jpg',
  food: 'food.jpg',
  text: 'text.webp',
  drawing: 'drawing.webp',
  /** Same face as portrait — easier to compare basic / film looks. */
  basic: 'portrait.jpg',
  film: 'portrait.jpg',
  /** Creative shares the drawing sample for now. */
  creative: 'drawing.webp',
}

/** Parse preset id / category / cssPreview from FILTER_PRESETS only. */
function loadPresets() {
  const src = readFileSync(join(root, 'src/utils/filterPresets.ts'), 'utf8')
  const start = src.indexOf('export const FILTER_PRESETS')
  if (start < 0) throw new Error('FILTER_PRESETS not found')
  const body = src.slice(start)
  const presets = []
  const blockRe =
    /\{\s*id:\s*'([^']+)'[\s\S]*?category:\s*'([^']+)'[\s\S]*?cssPreview:\s*'([^']*)'/g
  let m
  while ((m = blockRe.exec(body))) {
    presets.push({ id: m[1], category: m[2], cssPreview: m[3] || 'none' })
  }
  if (!presets.length) throw new Error('No filter presets parsed from filterPresets.ts')
  return presets
}

function baseFileFor(category) {
  const name = CATEGORY_BASE[category]
  if (!name) throw new Error(`No base image for category: ${category}`)
  const path = join(samplesDir, name)
  if (!existsSync(path)) throw new Error(`Missing base sample: ${path}`)
  return path
}

function toDataUrl(filePath) {
  const buf = readFileSync(filePath)
  const mime = filePath.endsWith('.png')
    ? 'image/png'
    : filePath.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg'
  return `data:${mime};base64,${buf.toString('base64')}`
}

async function main() {
  const presets = loadPresets()
  mkdirSync(outDir, { recursive: true })

  const bases = Object.fromEntries(
    [...new Set(Object.values(CATEGORY_BASE))].map((name) => [
      name,
      toDataUrl(join(samplesDir, name)),
    ]),
  )

  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()

  for (const preset of presets) {
    const baseName = CATEGORY_BASE[preset.category]
    const imgSrc = bases[baseName]
    const filter = preset.cssPreview?.trim() || 'none'

    const dataUrl = await page.evaluate(
      async ({ imgSrc, filter, size }) => {
        const img = new Image()
        await new Promise((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('image load failed'))
          img.src = imgSrc
        })
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('no 2d context')
        const iw = img.naturalWidth || img.width
        const ih = img.naturalHeight || img.height
        const scale = Math.max(size / iw, size / ih)
        const dw = iw * scale
        const dh = ih * scale
        const dx = (size - dw) / 2
        const dy = (size - dh) / 2
        ctx.filter = filter === 'none' ? 'none' : filter
        ctx.drawImage(img, dx, dy, dw, dh)
        return canvas.toDataURL('image/webp', 0.85)
      },
      { imgSrc, filter, size: SIZE },
    )

    const comma = dataUrl.indexOf(',')
    if (comma < 0 || !dataUrl.startsWith('data:image/webp')) {
      throw new Error(`Bake failed for ${preset.id}: unexpected data URL`)
    }
    const outPath = join(outDir, `${preset.id}.webp`)
    writeFileSync(outPath, Buffer.from(dataUrl.slice(comma + 1), 'base64'))
    console.log(`baked ${preset.id} (${preset.category}) ← ${baseName}`)
  }

  await browser.close()
  console.log(`Done: ${presets.length} previews → ${pathToFileURL(outDir).href}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
