import {
  Canvas2dFilterBackend,
  config,
  FabricImage,
  getEnv,
  getFilterBackend,
  initFilterBackend,
  setFilterBackend,
  type WebGLFilterBackend,
} from 'fabric'

/**
 * Floor for WebGL filter tiles. Fabric defaults to 4096 — below many DSLR stills
 * (e.g. 6000×4000 / 4961×3508 scans). We raise toward the GPU max when possible.
 */
export const DSLR_TEXTURE_FLOOR = 8192

/** Overlap so blur / convolute tiles do not seam. */
export const FILTER_TILE_OVERLAP = 48

/**
 * Conservative CPU tile edge. Used whenever WebGL cannot cover the image in one
 * pass — avoids Fabric's 4096 default silently clipping the right/bottom.
 */
export const CPU_FILTER_TILE = 2048

type ImageFilterInternals = FabricImage & {
  _originalElement?: CanvasImageSource
  _element?: CanvasImageSource
  _filteredEl?: HTMLCanvasElement
  _filterScalingX?: number
  _filterScalingY?: number
  cacheKey?: string
  removeTexture?: (key: string) => void
}

type FilterLike = {
  isNeutralState?: () => boolean
}

type FilterBackendLike = {
  applyFilters: (
    filters: FilterLike[],
    source: CanvasImageSource,
    width: number,
    height: number,
    target: HTMLCanvasElement,
    cacheKey?: string,
  ) => unknown
  tileSize?: number
}

/** Dedicated 2d backend — no WebGL texture ceiling, no copyGLTo2D flip residue. */
const cpuFilterBackend = new Canvas2dFilterBackend() as unknown as FilterBackendLike

function probeGpuMaxTextureSize() {
  const probe = getEnv().WebGLProbe as { maxTextureSize?: number }
  if (!probe.maxTextureSize) {
    try {
      setFilterBackend(initFilterBackend())
    } catch {
      // Probe failed — treat as no GL headroom.
    }
  }
  return probe.maxTextureSize || 0
}

function isWebGlBackend(backend: unknown): backend is WebGLFilterBackend {
  return Boolean(
    backend &&
      typeof backend === 'object' &&
      'tileSize' in backend &&
      typeof (backend as WebGLFilterBackend).tileSize === 'number' &&
      'gl' in backend,
  )
}

/** Actual WebGL filter canvas edge, or 0 when GL filtering is unavailable. */
export function actualWebGlTileSize() {
  const backend = getFilterBackend(false)
  if (isWebGlBackend(backend)) return Math.max(0, backend.tileSize || 0)
  return 0
}

/**
 * Ensure the Fabric WebGL filter backend tile is large enough for DSLR / scans.
 * Returns the *actual* GL tile edge after init (0 if GL unavailable / unsupported).
 */
export function ensureFabricFilterTextureSize(minEdgePx: number) {
  const gpuMax = probeGpuMaxTextureSize()
  if (!gpuMax) return 0

  const floor = Math.min(DSLR_TEXTURE_FLOOR, gpuMax)
  const needed = Math.max(floor, Math.ceil(Math.max(1, minEdgePx)))
  const target = Math.min(needed, gpuMax)

  if (!config.enableGLFiltering) config.enableGLFiltering = true
  if (config.maxCacheSideLimit < target) {
    config.maxCacheSideLimit = target
  }

  const existing = getFilterBackend(false)
  if (
    isWebGlBackend(existing) &&
    existing.tileSize >= target &&
    config.textureSize >= target &&
    config.enableGLFiltering
  ) {
    return existing.tileSize
  }

  config.textureSize = target
  try {
    setFilterBackend(initFilterBackend())
  } catch {
    return actualWebGlTileSize()
  }
  return actualWebGlTileSize()
}

/** Edge length to size the filter tile for a Fabric image-like object. */
export function filterTextureEdgeForImage(img: {
  width?: number | null
  height?: number | null
  getElement?: () => CanvasImageSource | HTMLImageElement | HTMLCanvasElement | null
}): number {
  try {
    const el = img.getElement?.() as
      | HTMLImageElement
      | HTMLCanvasElement
      | ImageBitmap
      | null
      | undefined
    if (el) {
      const w =
        'naturalWidth' in el && el.naturalWidth
          ? el.naturalWidth
          : 'width' in el
            ? Number(el.width) || 0
            : 0
      const h =
        'naturalHeight' in el && el.naturalHeight
          ? el.naturalHeight
          : 'height' in el
            ? Number(el.height) || 0
            : 0
      if (w > 0 && h > 0) return Math.max(w, h)
    }
  } catch {
    // Fall through to fabric width/height.
  }
  return Math.max(1, Math.round(img.width || 1), Math.round(img.height || 1))
}

function sourceSize(el: CanvasImageSource) {
  if (el instanceof HTMLImageElement) {
    return {
      width: Math.max(1, el.naturalWidth || el.width || 1),
      height: Math.max(1, el.naturalHeight || el.height || 1),
    }
  }
  if (el instanceof HTMLCanvasElement) {
    return { width: Math.max(1, el.width), height: Math.max(1, el.height) }
  }
  if (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap) {
    return { width: Math.max(1, el.width), height: Math.max(1, el.height) }
  }
  const anyEl = el as { width?: number; height?: number }
  return {
    width: Math.max(1, Number(anyEl.width) || 1),
    height: Math.max(1, Number(anyEl.height) || 1),
  }
}

function normalizeFilters(list: FilterLike[] | null | undefined) {
  return (list || []).filter((f) => {
    if (!f) return false
    return typeof f.isNeutralState !== 'function' || !f.isNeutralState()
  })
}

/**
 * WebGLFilterBackend.copyGLTo2D leaves a translate+flip on the 2d context.
 * Reusing the same canvas without resetting draws the next pass off-canvas.
 */
export function prepareFilterTargetCanvas(
  target: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  if (target.width !== w || target.height !== h) {
    target.width = w
    target.height = h
  }
  const ctx = target.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return ctx
}

function runBackendFilters(
  backend: FilterBackendLike,
  filters: FilterLike[],
  source: CanvasImageSource,
  width: number,
  height: number,
  target: HTMLCanvasElement,
  cacheKey?: string,
) {
  prepareFilterTargetCanvas(target, width, height)
  backend.applyFilters(filters, source, width, height, target, cacheKey)
  const ctx = target.getContext('2d')
  ctx?.setTransform(1, 0, 0, 1, 0, 0)
}

function stitchFilteredTiles(
  filters: FilterLike[],
  original: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  dest: HTMLCanvasElement,
  tileSize: number,
) {
  const overlap = FILTER_TILE_OVERLAP
  const core = Math.max(1, tileSize - overlap * 2)
  const destCtx = prepareFilterTargetCanvas(dest, sourceWidth, sourceHeight)
  if (!destCtx) return false

  const tileSrc = document.createElement('canvas')
  const tileOut = document.createElement('canvas')
  const srcCtx = tileSrc.getContext('2d')
  if (!srcCtx) return false

  for (let coreY = 0; coreY < sourceHeight; coreY += core) {
    for (let coreX = 0; coreX < sourceWidth; coreX += core) {
      const coreW = Math.min(core, sourceWidth - coreX)
      const coreH = Math.min(core, sourceHeight - coreY)
      const srcX = Math.max(0, coreX - overlap)
      const srcY = Math.max(0, coreY - overlap)
      const srcR = Math.min(sourceWidth, coreX + coreW + overlap)
      const srcB = Math.min(sourceHeight, coreY + coreH + overlap)
      const tw = Math.max(1, srcR - srcX)
      const th = Math.max(1, srcB - srcY)

      if (tileSrc.width !== tw || tileSrc.height !== th) {
        tileSrc.width = tw
        tileSrc.height = th
      } else {
        srcCtx.setTransform(1, 0, 0, 1, 0, 0)
        srcCtx.clearRect(0, 0, tw, th)
      }
      srcCtx.drawImage(original, srcX, srcY, tw, th, 0, 0, tw, th)

      // CPU tiles — never WebGL (texture ceiling + flip residue).
      runBackendFilters(cpuFilterBackend, filters, tileSrc, tw, th, tileOut)

      const localX = coreX - srcX
      const localY = coreY - srcY
      destCtx.drawImage(
        tileOut,
        localX,
        localY,
        coreW,
        coreH,
        coreX,
        coreY,
        coreW,
        coreH,
      )
    }
  }
  return true
}

/**
 * Apply image filters without hitting Fabric's WebGL texture ceiling.
 *
 * WebGL (default textureSize 4096) silently clips e.g. 4961×3508 scans on the
 * right/bottom. We always filter on Canvas2d — single pass when small, tiled
 * when larger — so results match the full source bitmap.
 */
export function applyFabricImageFilters(
  img: FabricImage,
  filtersOverride?: FilterLike[] | null,
) {
  const filters = normalizeFilters(
    filtersOverride !== undefined && filtersOverride !== null
      ? filtersOverride
      : (img.filters as FilterLike[] | undefined),
  )
  const internals = img as ImageFilterInternals
  internals.removeTexture?.(`${internals.cacheKey || ''}_filtered`)
  img.set('dirty', true)

  if (!filters.length) {
    if (internals._originalElement) {
      internals._element = internals._originalElement
      internals._filteredEl = undefined
      internals._filterScalingX = 1
      internals._filterScalingY = 1
    }
    return
  }

  const original =
    internals._originalElement ||
    (img.getElement?.() as CanvasImageSource | undefined) ||
    null
  if (!original) return

  const { width: sourceWidth, height: sourceHeight } = sourceSize(original)
  // Still raise Fabric's GL tile / cache limits for any stock call sites.
  ensureFabricFilterTextureSize(Math.max(sourceWidth, sourceHeight))

  let dest = internals._filteredEl
  if (!dest || dest.width !== sourceWidth || dest.height !== sourceHeight) {
    dest = document.createElement('canvas')
    dest.width = sourceWidth
    dest.height = sourceHeight
    internals._filteredEl = dest
  }

  // Some GPUs clamp canvas dimensions (commonly 4096). Scale the full source
  // into the allocated surface so crop/cover see a complete bitmap, not a
  // top-left fragment inside a still-oversized Fabric width/height.
  let filterSource: CanvasImageSource = original
  let filterW = sourceWidth
  let filterH = sourceHeight
  if (dest.width < sourceWidth || dest.height < sourceHeight) {
    const clampedW = dest.width
    const clampedH = dest.height
    console.warn(
      `[tututool] filter canvas clamped to ${clampedW}×${clampedH} (wanted ${sourceWidth}×${sourceHeight}); scaling source to fit`,
    )
    const fitted = document.createElement('canvas')
    fitted.width = clampedW
    fitted.height = clampedH
    const fitCtx = fitted.getContext('2d')
    if (fitCtx) {
      fitCtx.drawImage(original, 0, 0, clampedW, clampedH)
      filterSource = fitted
      filterW = clampedW
      filterH = clampedH
    }
  }

  if (filterW <= CPU_FILTER_TILE && filterH <= CPU_FILTER_TILE) {
    runBackendFilters(
      cpuFilterBackend,
      filters,
      filterSource,
      filterW,
      filterH,
      dest,
    )
  } else {
    const ok = stitchFilteredTiles(
      filters,
      filterSource,
      filterW,
      filterH,
      dest,
      CPU_FILTER_TILE,
    )
    if (!ok) {
      runBackendFilters(
        cpuFilterBackend,
        filters,
        filterSource,
        filterW,
        filterH,
        dest,
      )
    }
  }

  internals._element = dest
  internals._filteredEl = dest
  internals._filterScalingX = 1
  internals._filterScalingY = 1
  // Keep Fabric logical size on the *allocated* bitmap (may be GPU-clamped).
  // A stale larger width/height makes crop cover-scale = 1 while _renderFill
  // only paints the element — image sits in the top-left of an oversized frame.
  const outW = dest.width
  const outH = dest.height
  if (Math.round(img.width || 0) !== outW || Math.round(img.height || 0) !== outH) {
    img.set({ width: outW, height: outH })
  }
}

let filterPatchInstalled = false

/**
 * Route FabricImage.applyFilters through our tiling-safe path (setElement,
 * history restore, and any stock call sites).
 */
export function installFabricFilterPatch() {
  if (filterPatchInstalled) return
  filterPatchInstalled = true
  const proto = FabricImage.prototype as FabricImage & {
    applyFilters: (filters?: FilterLike[]) => void
  }
  proto.applyFilters = function applyFiltersPatched(filters) {
    applyFabricImageFilters(this, filters)
  }
}

installFabricFilterPatch()
