import {
  classRegistry,
  FabricImage,
  StaticCanvas,
  util,
  type FabricObject,
} from 'fabric'
import { applyFabricImageFilters } from '@/utils/fabricFilterBackend'
import type { ComposeFilterSnapshot, ComposeOverlaySnapshot, ComposeSheetEdit } from '@/utils/composeEditStack'
import { isComposeSheetEditEmpty } from '@/utils/composeEditStack'

type FilterCtor = {
  fromObject?: (obj: Record<string, unknown>) => Promise<unknown> | unknown
}

export async function restoreComposeFilters(snapshots: ComposeFilterSnapshot[]) {
  const restored: unknown[] = []
  for (const snap of snapshots) {
    const type = typeof snap.type === 'string' ? snap.type : ''
    if (!type || !classRegistry.has(type)) continue
    const Ctor = classRegistry.getClass(type) as FilterCtor
    if (!Ctor?.fromObject) continue
    restored.push(await Ctor.fromObject(snap))
  }
  return restored
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('合成编辑层失败'))
      else resolve(blob)
    }, 'image/png')
  })
}

/** Bake serialized Fabric filters into a source blob (compose export / replay). */
export async function applyComposeFiltersToBlob(
  blob: Blob,
  filters: ComposeFilterSnapshot[],
): Promise<Blob> {
  if (!filters.length) return blob
  const url = URL.createObjectURL(blob)
  try {
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    img.filters = (await restoreComposeFilters(filters)) as FabricImage['filters']
    applyFabricImageFilters(img)
    const source = (img as FabricImage & { _filteredEl?: HTMLCanvasElement })._filteredEl
      ?? (img.getElement() as CanvasImageSource)
    const width = Math.max(1, Math.round(img.width || 1))
    const height = Math.max(1, Math.round(img.height || 1))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.drawImage(source, 0, 0, width, height)
    return canvasToPngBlob(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Rasterize paper-space overlay objects to a transparent PNG. */
export async function rasterizeComposeOverlays(
  overlays: ComposeOverlaySnapshot[],
  paperW: number,
  paperH: number,
): Promise<Blob | null> {
  if (!overlays.length) return null
  const width = Math.max(1, Math.round(paperW))
  const height = Math.max(1, Math.round(paperH))
  const el = document.createElement('canvas')
  const canvas = new StaticCanvas(el, {
    width,
    height,
    enableRetinaScaling: false,
    renderOnAddRemove: false,
  })
  try {
    const objects = await util.enlivenObjects<FabricObject>(overlays)
    for (const obj of objects) canvas.add(obj)
    canvas.renderAll()
    return canvasToPngBlob(canvas.getElement())
  } finally {
    canvas.dispose()
  }
}

export async function materializeComposeSheetEdit<T extends { id: string; blob: Blob; url: string }>(
  edit: ComposeSheetEdit,
  pages: T[],
): Promise<{
  pages: T[]
  revoke: () => void
}> {
  if (isComposeSheetEditEmpty(edit) || !edit.filters.length) {
    return { pages, revoke: () => undefined }
  }
  const created: string[] = []
  const next = []
  for (const page of pages) {
    const blob = await applyComposeFiltersToBlob(page.blob, edit.filters)
    const url = URL.createObjectURL(blob)
    created.push(url)
    next.push({ ...page, blob, url })
  }
  return {
    pages: next,
    revoke: () => {
      for (const url of created) URL.revokeObjectURL(url)
    },
  }
}
