import type { PdfComposeItem } from '@/composables/useFabricCanvas'
import type { PdfFreePose, PdfPageItem } from '@/stores/pdfConvert'
import { fitBox } from '@/utils/flatCanvas'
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
} from '@/utils/pdfLayouts'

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
