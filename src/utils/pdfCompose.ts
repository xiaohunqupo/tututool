import type { PdfComposeItem } from '@/composables/useFabricCanvas'
import type { PdfFreePose, PdfPageItem } from '@/stores/pdfConvert'
import { fitBox } from '@/utils/flatCanvas'
import { loadImageElement } from '@/utils/imageCodecs'
import {
  cellsPerOutputPage,
  chunkPages,
  layoutCellRects,
  pageSizePx,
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
  const paper = pageSizePx(options.paper, options.orientation, scale)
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
  /** Full-paper transparent PNG with watermark only; null when none. */
  watermarkBlob: Blob | null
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

/**
 * Rasterize each compose item to its own content-sized bitmap and page rect.
 * Page letterboxing stays outside the image objects (PDF/Word place tiles by rect).
 */
export async function rasterizePdfComposeTiles(
  sheet: PdfComposeSheet,
  options?: {
    watermark?: PdfWatermarkRecipe
    quality?: number
  },
): Promise<PdfComposeTilesResult> {
  const quality = options?.quality ?? 0.92
  const tiles: PdfComposeTile[] = []

  for (const item of sheet.items) {
    const img = await loadImageElement(item.url)
    const natW = Math.max(1, img.naturalWidth || img.width || 1)
    const natH = Math.max(1, img.naturalHeight || img.height || 1)
    const { scaleX, scaleY } = itemDisplayScale(item, natW, natH)
    const dispW = Math.max(1, natW * scaleX)
    const dispH = Math.max(1, natH * scaleY)
    const angleDeg = item.angle ?? 0
    const rad = (angleDeg * Math.PI) / 180

    let tileW: number
    let tileH: number
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')

    if (Math.abs(angleDeg) < 0.01) {
      tileW = Math.max(1, Math.round(dispW))
      tileH = Math.max(1, Math.round(dispH))
      canvas.width = tileW
      canvas.height = tileH
      ctx.drawImage(img, 0, 0, tileW, tileH)
    } else {
      // Bake rotation into the tile; AABB becomes the page rect.
      const cos = Math.abs(Math.cos(rad))
      const sin = Math.abs(Math.sin(rad))
      tileW = Math.max(1, Math.round(dispW * cos + dispH * sin))
      tileH = Math.max(1, Math.round(dispW * sin + dispH * cos))
      canvas.width = tileW
      canvas.height = tileH
      ctx.translate(tileW / 2, tileH / 2)
      ctx.rotate(rad)
      ctx.drawImage(img, -dispW / 2, -dispH / 2, dispW, dispH)
    }

    const left = item.left - tileW / 2
    const top = item.top - tileH / 2
    tiles.push({
      id: item.id,
      blob: await canvasToBlob(canvas, 'image/jpeg', quality),
      left,
      top,
      width: tileW,
      height: tileH,
    })
  }

  let watermarkBlob: Blob | null = null
  const recipe = options?.watermark
  if (recipe && recipe.style && recipe.style !== 'none') {
    const width = Math.max(1, Math.round(sheet.paperW))
    const height = Math.max(1, Math.round(sheet.paperH))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.clearRect(0, 0, width, height)
    paintPdfWatermark(ctx, width, height, recipe)
    watermarkBlob = await canvasToBlob(canvas, 'image/png')
  }

  return {
    tiles,
    watermarkBlob,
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

  const { tiles, watermarkBlob } = await rasterizePdfComposeTiles(sheet, options)
  for (const tile of tiles) {
    const img = await loadImageElement(tile.blob)
    ctx.drawImage(img, tile.left, tile.top, tile.width, tile.height)
  }
  if (watermarkBlob) {
    const mark = await loadImageElement(watermarkBlob)
    ctx.drawImage(mark, 0, 0, width, height)
  }

  return canvasToBlob(canvas, 'image/jpeg', options?.quality ?? 0.92)
}
