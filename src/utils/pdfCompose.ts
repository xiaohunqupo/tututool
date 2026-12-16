import type { PdfComposeItem } from '@/composables/useFabricCanvas'
import type { PdfFreePose, PdfPageItem } from '@/stores/pdfConvert'
import { fitBox } from '@/utils/flatCanvas'
import { loadImageElement } from '@/utils/imageCodecs'
import {
  cellsPerOutputPage,
  chunkPages,
  layoutCellRects,
  pageSizePt,
  pageSizePxFromPt,
  resolveLayoutId,
  type PdfExportMode,
  type PdfLayoutId,
  type PdfOrientation,
  type PdfPaperSize,
  type PdfStitchMode,
  type PdfWatermarkRecipe,
} from '@/utils/pdfLayouts'
import { paintPdfWatermark } from '@/utils/pdfWatermark'

/** Raster scale for the Fabric compose paper (PDF pt × scale). */
export const PDF_COMPOSE_SCALE = 2

export type PdfComposeSheetOptions = {
  paper: PdfPaperSize
  orientation: PdfOrientation
  /**
   * When set, ignores `paper` / `orientation` (fixed PPT widescreen slide, etc.).
   * Units: PDF points (1/72″).
   */
  sizePt?: { width: number; height: number }
  /** Resolved margin in PDF points. */
  marginPt: number
  stitchMode: PdfStitchMode
  layoutId: PdfLayoutId
  exportMode: PdfExportMode
  outputPageIndex: number
  freePoses: Record<string, PdfFreePose>
  /** Free-stitch: source ids per output sheet. Ignored in template mode. */
  freeSheets?: string[][]
  scale?: number
}

export type PdfComposeSheet = {
  paperW: number
  paperH: number
  items: PdfComposeItem[]
}

function sheetPagesForCompose(
  pages: PdfPageItem[],
  options: PdfComposeSheetOptions,
): PdfPageItem[] {
  if (options.stitchMode === 'free') {
    const ids = options.freeSheets?.[options.outputPageIndex] ?? []
    const byId = new Map(pages.map((page) => [page.id, page]))
    const sheet: PdfPageItem[] = []
    for (const id of ids) {
      const page = byId.get(id)
      if (page) sheet.push(page)
    }
    return sheet
  }
  const perPage = cellsPerOutputPage({
    stitchMode: options.stitchMode,
    layoutId: options.layoutId,
    exportMode: options.exportMode,
  })
  const sheets = chunkPages(pages, perPage)
  return sheets[options.outputPageIndex] ?? []
}

export function buildPdfComposeSheet(
  pages: PdfPageItem[],
  options: PdfComposeSheetOptions,
): PdfComposeSheet {
  const scale = options.scale ?? PDF_COMPOSE_SCALE
  const paper = pageSizePxFromPt(
    options.sizePt ?? pageSizePt(options.paper, options.orientation),
    scale,
  )
  const marginPt = Math.max(0, options.marginPt)
  const marginPx = marginPt * scale
  const innerW = Math.max(1, paper.width - marginPx * 2)
  const innerH = Math.max(1, paper.height - marginPx * 2)
  const sheet = sheetPagesForCompose(pages, options)
  const free =
    options.stitchMode === 'free' || options.exportMode === 'perPage'
  const layoutId =
    options.exportMode === 'perPage'
      ? '1x1'
      : resolveLayoutId(options.stitchMode, options.layoutId)

  const items: PdfComposeItem[] = []

  if (free) {
    const sheetIndex = options.outputPageIndex
    for (const page of sheet) {
      const pose =
        options.freePoses[`${sheetIndex}:${page.id}`] ?? options.freePoses[page.id]
      if (pose) {
        items.push({
          id: page.id,
          url: page.url,
          left: pose.left,
          top: pose.top,
          boxW: innerW,
          boxH: innerH,
          scaleX: pose.scaleX,
          scaleY: pose.scaleY,
          angle: pose.angle,
          locked: false,
        })
        continue
      }
      const box = fitBox(innerW, innerH, page.width, page.height)
      items.push({
        id: page.id,
        url: page.url,
        left: marginPx + box.x + box.w / 2,
        top: marginPx + box.y + box.h / 2,
        boxW: box.w,
        boxH: box.h,
        locked: false,
      })
    }
  } else {
    const rects = layoutCellRects(innerW, innerH, layoutId, marginPt, scale)
    rects.forEach((rect, index) => {
      const page = sheet[index]
      if (!page) return
      const box = fitBox(rect.width, rect.height, page.width, page.height)
      items.push({
        id: page.id,
        url: page.url,
        left: marginPx + rect.left + box.x + box.w / 2,
        top: marginPx + rect.top + box.y + box.h / 2,
        boxW: box.w,
        boxH: box.h,
        locked: true,
      })
    })
  }

  return { paperW: paper.width, paperH: paper.height, items }
}

/** One source image as placed on the compose paper (no page letterbox baked in). */
export type PdfComposeTile = {
  id: string
  blob: Blob
  /** Top-left of the tile on the compose paper (px, top-left origin). */
  left: number
  top: number
  width: number
  height: number
}

export type PdfComposeTilesResult = {
  tiles: PdfComposeTile[]
  /**
   * Full-paper transparent PNG when scope=page (one per page).
   * Null when scope=image.
   */
  watermarkBlob: Blob | null
  /**
   * Per-image watermark objects when mode=object and scope=image.
   * Same page rect as the matching content tile; never duplicated for page scope.
   */
  watermarkTiles: PdfComposeTile[]
  /** When true, `watermarkBlob` is drawn under content tiles (baked + page). */
  watermarkBehind: boolean
  paperW: number
  paperH: number
}

function itemDisplayScale(item: PdfComposeItem, natW: number, natH: number) {
  let scaleX = item.scaleX
  let scaleY = item.scaleY
  if (scaleX == null || scaleY == null) {
    const fit = Math.min(item.boxW / natW, item.boxH / natH)
    scaleX = fit
    scaleY = fit
  }
  return { scaleX, scaleY }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((next) => resolve(next), type, quality)
  })
  if (!blob) throw new Error('导出页面失败')
  return blob
}

function paintWatermarkCanvas(
  width: number,
  height: number,
  recipe: PdfWatermarkRecipe,
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.clearRect(0, 0, w, h)
  paintPdfWatermark(ctx, w, h, recipe)
  return canvas
}

/** Crop a page-sized watermark into an image-sized canvas (keeps page glyph scale). */
function cropWatermarkToRect(
  pageWatermark: HTMLCanvasElement,
  left: number,
  top: number,
  width: number,
  height: number,
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.drawImage(pageWatermark, left, top, w, h, 0, 0, w, h)
  return canvas
}

/**
 * Rasterize each compose item to its own content-sized bitmap and page rect.
 * Page letterboxing stays outside the image objects (PDF/Word/PPT place tiles by rect).
 *
 * Watermark matrix (glyph scale always follows the page; scope controls extent):
 * - baked + image: burn page-pattern crop into each tile only (no full-page layer)
 * - baked + page: burn into each tile + one full-page underlay
 * - object + image: plain tiles + one page-pattern crop object per tile
 * - object + page: plain tiles + one full-page watermark object (above content)
 *
 * When `keepOriginalImage` is set, the blob keeps native pixel dimensions while
 * `left/top/width/height` stay at the on-page display rect (export just scales down).
 */
export async function rasterizePdfComposeTiles(
  sheet: PdfComposeSheet,
  options?: {
    watermark?: PdfWatermarkRecipe
    quality?: number
    keepOriginalImage?: boolean
  },
): Promise<PdfComposeTilesResult> {
  const quality = options?.quality ?? 0.92
  const keepOriginalImage = options?.keepOriginalImage ?? false
  const recipe = options?.watermark
  const hasWatermark = Boolean(recipe && recipe.style && recipe.style !== 'none')
  const mode = recipe?.mode ?? 'baked'
  const scope = recipe?.scope ?? 'page'
  const bakeIntoTiles = hasWatermark && mode === 'baked'
  // Always paint at page size so image-scoped marks match page glyph scale/density.
  const pageWatermark = hasWatermark
    ? paintWatermarkCanvas(sheet.paperW, sheet.paperH, recipe!)
    : null

  const tiles: PdfComposeTile[] = []
  const watermarkTiles: PdfComposeTile[] = []

  for (const item of sheet.items) {
    const img = await loadImageElement(item.url)
    const natW = Math.max(1, img.naturalWidth || img.width || 1)
    const natH = Math.max(1, img.naturalHeight || img.height || 1)
    const { scaleX, scaleY } = itemDisplayScale(item, natW, natH)
    const dispW = Math.max(1, natW * scaleX)
    const dispH = Math.max(1, natH * scaleY)
    // Bake pixels: native size when preserving; otherwise fit-to-display (legacy).
    const bakeW = keepOriginalImage ? natW : dispW
    const bakeH = keepOriginalImage ? natH : dispH
    const angleDeg = item.angle ?? 0
    const rad = (angleDeg * Math.PI) / 180
    const cos = Math.abs(Math.cos(rad))
    const sin = Math.abs(Math.sin(rad))

    let bakeTileW: number
    let bakeTileH: number
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')

    if (Math.abs(angleDeg) < 0.01) {
      bakeTileW = Math.max(1, Math.round(bakeW))
      bakeTileH = Math.max(1, Math.round(bakeH))
      canvas.width = bakeTileW
      canvas.height = bakeTileH
      ctx.drawImage(img, 0, 0, bakeTileW, bakeTileH)
    } else {
      // Bake rotation into the tile; AABB becomes the page rect when not preserving.
      bakeTileW = Math.max(1, Math.round(bakeW * cos + bakeH * sin))
      bakeTileH = Math.max(1, Math.round(bakeW * sin + bakeH * cos))
      canvas.width = bakeTileW
      canvas.height = bakeTileH
      ctx.translate(bakeTileW / 2, bakeTileH / 2)
      ctx.rotate(rad)
      ctx.drawImage(img, -bakeW / 2, -bakeH / 2, bakeW, bakeH)
    }

    // Placement always follows the on-page display AABB (may differ from bake size).
    const placeW =
      Math.abs(angleDeg) < 0.01
        ? Math.max(1, Math.round(dispW))
        : Math.max(1, Math.round(dispW * cos + dispH * sin))
    const placeH =
      Math.abs(angleDeg) < 0.01
        ? Math.max(1, Math.round(dispH))
        : Math.max(1, Math.round(dispW * sin + dispH * cos))
    const left = item.left - placeW / 2
    const top = item.top - placeH / 2

    if (bakeIntoTiles && pageWatermark) {
      // Same page pattern for image/page scope — scope only limits where it is applied.
      // Stretch the display-rect crop onto the bake canvas when sizes differ.
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(
        pageWatermark,
        left,
        top,
        placeW,
        placeH,
        0,
        0,
        bakeTileW,
        bakeTileH,
      )
    }

    tiles.push({
      id: item.id,
      blob: await canvasToBlob(canvas, 'image/jpeg', quality),
      left,
      top,
      width: placeW,
      height: placeH,
    })

    // Object + image: crop page pattern into an image-sized watermark object.
    if (hasWatermark && mode === 'object' && scope === 'image' && pageWatermark) {
      const markCanvas = cropWatermarkToRect(pageWatermark, left, top, placeW, placeH)
      watermarkTiles.push({
        id: `wm-${item.id}`,
        blob: await canvasToBlob(markCanvas, 'image/png'),
        left,
        top,
        width: placeW,
        height: placeH,
      })
    }
  }

  // Full-page layer only when scope is page (never for image scope).
  let watermarkBlob: Blob | null = null
  let watermarkBehind = false
  if (hasWatermark && pageWatermark && scope === 'page') {
    watermarkBlob = await canvasToBlob(pageWatermark, 'image/png')
    // Baked: under content; object: above content.
    watermarkBehind = mode === 'baked'
  }

  return {
    tiles,
    watermarkBlob,
    watermarkTiles,
    watermarkBehind,
    paperW: sheet.paperW,
    paperH: sheet.paperH,
  }
}

/**
 * Full-page raster (legacy / preview). Prefer {@link rasterizePdfComposeTiles} for export.
 */
export async function rasterizePdfComposeSheet(
  sheet: PdfComposeSheet,
  options?: {
    watermark?: PdfWatermarkRecipe
    quality?: number
  },
): Promise<Blob> {
  const width = Math.max(1, Math.round(sheet.paperW))
  const height = Math.max(1, Math.round(sheet.paperH))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  const { tiles, watermarkBlob, watermarkTiles, watermarkBehind } =
    await rasterizePdfComposeTiles(sheet, options)
  if (watermarkBlob && watermarkBehind) {
    const mark = await loadImageElement(watermarkBlob)
    ctx.drawImage(mark, 0, 0, width, height)
  }
  for (const tile of tiles) {
    const img = await loadImageElement(tile.blob)
    ctx.drawImage(img, tile.left, tile.top, tile.width, tile.height)
  }
  if (watermarkBlob && !watermarkBehind) {
    const mark = await loadImageElement(watermarkBlob)
    ctx.drawImage(mark, 0, 0, width, height)
  }
  for (const markTile of watermarkTiles) {
    const img = await loadImageElement(markTile.blob)
    ctx.drawImage(img, markTile.left, markTile.top, markTile.width, markTile.height)
  }

  return canvasToBlob(canvas, 'image/jpeg', options?.quality ?? 0.92)
}
