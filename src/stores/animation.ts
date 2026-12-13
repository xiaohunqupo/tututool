import { computed, markRaw, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  blobToRgbaFrame,
  decodeAnimated,
  encodeAnimated,
  framePixelsToPngBlob,
  mimeForAnimatedKind,
  type AnimatedKind,
  type DecodedAnimation,
  type EncodeAnimatedFrame,
} from '@/utils/animatedImage'

export type AnimationFrame = {
  id: string
  delayMs: number
  width: number
  height: number
  /** Object URL of a PNG snapshot for thumbs / Fabric load. */
  url: string
  /** Kept for encode without re-fetch when possible. */
  rgba: Uint8ClampedArray
}

/**
 * Scrub surfaces live outside Pinia reactivity (canvas nodes must not be proxied).
 * Keyed by frame id; invalidated whenever that frame's pixels are rewritten.
 */
const frameSurfaces = new Map<string, HTMLCanvasElement>()

/** Paint rgba into a canvas. Copies once into an ArrayBuffer-backed view for ImageData. */
function paintRgba(surface: HTMLCanvasElement, rgba: Uint8ClampedArray, width: number, height: number) {
  const ctx = surface.getContext('2d')
  if (!ctx) throw new Error('2d context unavailable')
  // ImageData requires ArrayBuffer (not SharedArrayBuffer) — always materialize a copy.
  const pixels = new Uint8ClampedArray(rgba)
  ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
}

/** Ensure a GPU-friendly canvas for scrubbing (drawImage). Built lazily from rgba. */
export function ensureFrameSurface(frame: AnimationFrame): HTMLCanvasElement {
  const w = Math.max(1, Math.round(frame.width))
  const h = Math.max(1, Math.round(frame.height))
  let surface = frameSurfaces.get(frame.id)
  if (!surface || surface.width !== w || surface.height !== h) {
    surface = markRaw(document.createElement('canvas'))
    surface.width = w
    surface.height = h
    paintRgba(surface, frame.rgba, w, h)
    frameSurfaces.set(frame.id, surface)
    return surface
  }
  return surface
}

function dropFrameSurface(id: string) {
  frameSurfaces.delete(id)
}

function clearAllFrameSurfaces() {
  frameSurfaces.clear()
}

function newId(): string {
  return `frm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function revokeUrl(url: string | null | undefined) {
  if (url) URL.revokeObjectURL(url)
}

export const useAnimationStore = defineStore('animation', () => {
  const kind = ref<AnimatedKind | null>(null)
  /** 0 = infinite */
  const loop = ref(0)
  const frames = ref<AnimationFrame[]>([])
  const selectedIds = ref<string[]>([])
  const activeId = ref<string | null>(null)
  const playing = ref(false)
  /**
   * Canvas pixels for the active frame have uncommitted edits.
   * Distinct from workspace.dirty (reorder / delay / loop also dirty the doc).
   */
  const canvasDirty = ref(false)
  let playTimer: ReturnType<typeof setTimeout> | null = null
  /** Invalidates an in-flight async play loop when stop/restart happens. */
  let playGen = 0
  let playSleepResolve: (() => void) | null = null

  const active = computed(() => kind.value != null && frames.value.length > 0)

  function markCanvasDirty() {
    if (kind.value != null && frames.value.length > 0) canvasDirty.value = true
  }

  function clearCanvasDirty() {
    canvasDirty.value = false
  }
  const frameCount = computed(() => frames.value.length)
  const activeFrame = computed(
    () => frames.value.find((f) => f.id === activeId.value) ?? frames.value[0] ?? null,
  )
  const selectedFrames = computed(() =>
    frames.value.filter((f) => selectedIds.value.includes(f.id)),
  )
  /** Delay shown in tools: active frame, or shared value when multi-select agrees. */
  const selectionDelayMs = computed(() => {
    const sel = selectedFrames.value
    if (!sel.length) return activeFrame.value?.delayMs ?? 100
    const first = sel[0]!.delayMs
    return sel.every((f) => f.delayMs === first) ? first : first
  })

  function stopPlayback() {
    playing.value = false
    playGen += 1
    if (playTimer) {
      clearTimeout(playTimer)
      playTimer = null
    }
    if (playSleepResolve) {
      const resolve = playSleepResolve
      playSleepResolve = null
      resolve()
    }
  }

  function sleep(ms: number, gen: number): Promise<void> {
    return new Promise((resolve) => {
      if (gen !== playGen) {
        resolve()
        return
      }
      playSleepResolve = resolve
      playTimer = setTimeout(() => {
        playTimer = null
        playSleepResolve = null
        resolve()
      }, Math.max(0, ms))
    })
  }

  function clearFrames() {
    stopPlayback()
    for (const f of frames.value) revokeUrl(f.url)
    frames.value = []
    selectedIds.value = []
    activeId.value = null
    kind.value = null
    loop.value = 0
    canvasDirty.value = false
    clearAllFrameSurfaces()
  }

  async function loadFromDecoded(decoded: DecodedAnimation) {
    clearFrames()
    kind.value = decoded.kind
    loop.value = decoded.loop
    const next: AnimationFrame[] = []
    for (const fr of decoded.frames) {
      const blob = await framePixelsToPngBlob(fr)
      const url = URL.createObjectURL(blob)
      next.push({
        id: newId(),
        delayMs: fr.delayMs,
        width: fr.width,
        height: fr.height,
        url,
        rgba: fr.rgba,
      })
    }
    frames.value = next
    const first = next[0]
    if (first) {
      activeId.value = first.id
      selectedIds.value = [first.id]
      // First paint path: build surfaces for the first few frames off the hot click path.
      queueMicrotask(() => warmSurfacesAround(first.id, 2))
    }
  }

  /** Build scrub surfaces around an id (sync for center, idle for neighbors). */
  function warmSurfacesAround(id: string, radius = 1) {
    const list = frames.value
    const idx = list.findIndex((f) => f.id === id)
    if (idx < 0) return
    const center = list[idx]
    if (center) ensureFrameSurface(center)
    const warmNeighbors = () => {
      // Re-read list in case frames changed while idle.
      const live = frames.value
      const at = live.findIndex((f) => f.id === id)
      if (at < 0) return
      for (let d = 1; d <= radius; d++) {
        const a = live[at - d]
        const b = live[at + d]
        if (a) ensureFrameSurface(a)
        if (b) ensureFrameSurface(b)
      }
    }
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => warmNeighbors(), { timeout: 200 })
    } else {
      queueMicrotask(warmNeighbors)
    }
  }

  async function loadFromBlob(blob: Blob | File) {
    const decoded = await decodeAnimated(blob)
    await loadFromDecoded(decoded)
    return decoded
  }

  function setLoop(value: number) {
    loop.value = Math.max(0, Math.min(0xffff, Math.round(value) || 0))
  }

  function setDelayForSelection(delayMs: number) {
    const ms = Math.max(10, Math.min(60_000, Math.round(delayMs) || 100))
    const ids = new Set(selectedIds.value.length ? selectedIds.value : activeId.value ? [activeId.value] : [])
    frames.value = frames.value.map((f) => (ids.has(f.id) ? { ...f, delayMs: ms } : f))
  }

  function select(id: string, opts?: { toggle?: boolean; range?: boolean }) {
    const index = frames.value.findIndex((f) => f.id === id)
    if (index < 0) return

    if (opts?.range && activeId.value) {
      const from = frames.value.findIndex((f) => f.id === activeId.value)
      if (from >= 0) {
        const lo = Math.min(from, index)
        const hi = Math.max(from, index)
        selectedIds.value = frames.value.slice(lo, hi + 1).map((f) => f.id)
        activeId.value = id
        return
      }
    }

    if (opts?.toggle) {
      const set = new Set(selectedIds.value)
      if (set.has(id) && set.size > 1) set.delete(id)
      else set.add(id)
      selectedIds.value = Array.from(set)
      activeId.value = id
      return
    }

    selectedIds.value = [id]
    activeId.value = id
  }

  function setSelection(ids: string[], active?: string) {
    const valid = ids.filter((id) => frames.value.some((f) => f.id === id))
    if (!valid.length) return
    selectedIds.value = valid
    activeId.value = active && valid.includes(active) ? active : valid[valid.length - 1]!
  }

  function reorder(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return
    const list = frames.value.slice()
    if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) return
    const [item] = list.splice(fromIndex, 1)
    if (!item) return
    list.splice(toIndex, 0, item)
    frames.value = list
  }

  async function writePixelsToIds(
    ids: string[],
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
  ) {
    const idSet = new Set(ids)
    const next = frames.value.slice()
    for (let i = 0; i < next.length; i++) {
      const f = next[i]!
      if (!idSet.has(f.id)) continue
      const copy = new Uint8ClampedArray(rgba)
      const blob = await framePixelsToPngBlob({
        rgba: copy,
        width,
        height,
        delayMs: f.delayMs,
      })
      revokeUrl(f.url)
      dropFrameSurface(f.id)
      const updated: AnimationFrame = {
        ...f,
        width,
        height,
        rgba: copy,
        url: URL.createObjectURL(blob),
      }
      // Refresh scrub surface immediately so the next click stays drawImage-fast.
      ensureFrameSurface(updated)
      next[i] = updated
    }
    frames.value = next
  }

  /** One-shot replace after batch adjust; avoids N reactive writes. */
  function replaceFramesFromBatch(
    updates: Array<{
      id: string
      rgba: Uint8ClampedArray
      width: number
      height: number
      blob: Blob
    }>,
  ) {
    if (!updates.length) return
    const map = new Map(updates.map((u) => [u.id, u]))
    const next = frames.value.slice()
    for (let i = 0; i < next.length; i++) {
      const f = next[i]!
      const u = map.get(f.id)
      if (!u) continue
      revokeUrl(f.url)
      dropFrameSurface(f.id)
      const updated: AnimationFrame = {
        ...f,
        width: u.width,
        height: u.height,
        rgba: u.rgba,
        url: URL.createObjectURL(u.blob),
      }
      ensureFrameSurface(updated)
      next[i] = updated
    }
    frames.value = next
  }

  async function bakeBlobToIds(blob: Blob, ids: string[]) {
    if (!ids.length) return
    const delay = activeFrame.value?.delayMs ?? 100
    const frame = await blobToRgbaFrame(blob, delay)
    await writePixelsToIds(ids, frame.rgba, frame.width, frame.height)
  }

  async function bakeBlobToSelection(blob: Blob) {
    const ids = selectedIds.value.length
      ? selectedIds.value
      : activeId.value
        ? [activeId.value]
        : []
    await bakeBlobToIds(blob, ids)
  }

  async function duplicateSelection() {
    const sel = selectedFrames.value
    if (!sel.length) return
    const insertAt =
      Math.max(...sel.map((f) => frames.value.findIndex((x) => x.id === f.id))) + 1
    const clones: AnimationFrame[] = []
    for (const f of sel) {
      const rgba = new Uint8ClampedArray(f.rgba)
      const blob = await framePixelsToPngBlob({
        rgba,
        width: f.width,
        height: f.height,
        delayMs: f.delayMs,
      })
      clones.push({
        id: newId(),
        delayMs: f.delayMs,
        width: f.width,
        height: f.height,
        url: URL.createObjectURL(blob),
        rgba,
      })
    }
    const list = frames.value.slice()
    list.splice(insertAt, 0, ...clones)
    frames.value = list
    selectedIds.value = clones.map((c) => c.id)
    activeId.value = clones[clones.length - 1]!.id
  }

  async function addBlankFrame(opts?: { width?: number; height?: number; delayMs?: number }) {
    const refFrame = activeFrame.value || frames.value[0]
    const width = opts?.width || refFrame?.width || 1
    const height = opts?.height || refFrame?.height || 1
    const delayMs = opts?.delayMs || refFrame?.delayMs || 100
    const rgba = new Uint8ClampedArray(width * height * 4)
    const blob = await framePixelsToPngBlob({ rgba, width, height, delayMs })
    const frame: AnimationFrame = {
      id: newId(),
      delayMs,
      width,
      height,
      url: URL.createObjectURL(blob),
      rgba,
    }
    const idx = activeId.value
      ? frames.value.findIndex((f) => f.id === activeId.value) + 1
      : frames.value.length
    const list = frames.value.slice()
    list.splice(Math.max(0, idx), 0, frame)
    frames.value = list
    selectedIds.value = [frame.id]
    activeId.value = frame.id
  }

  async function addFromBlob(blob: Blob, delayMs?: number) {
    const delay = delayMs ?? activeFrame.value?.delayMs ?? 100
    const framePx = await blobToRgbaFrame(blob, delay)
    const png = await framePixelsToPngBlob(framePx)
    const frame: AnimationFrame = {
      id: newId(),
      delayMs: delay,
      width: framePx.width,
      height: framePx.height,
      url: URL.createObjectURL(png),
      rgba: framePx.rgba,
    }
    const idx = activeId.value
      ? frames.value.findIndex((f) => f.id === activeId.value) + 1
      : frames.value.length
    const list = frames.value.slice()
    list.splice(Math.max(0, idx), 0, frame)
    frames.value = list
    selectedIds.value = [frame.id]
    activeId.value = frame.id
  }

  function removeSelection() {
    const ids = new Set(selectedIds.value)
    if (!ids.size) return
    if (frames.value.length - ids.size < 1) {
      // Keep at least one frame — clear selection to sole survivor if deleting all.
      if (frames.value.length === 1) return
      // Delete all but first remaining
    }
    const kept = frames.value.filter((f) => !ids.has(f.id))
    if (!kept.length) return
    for (const f of frames.value) {
      if (ids.has(f.id)) {
        revokeUrl(f.url)
        dropFrameSurface(f.id)
      }
    }
    frames.value = kept
    const nextActive =
      kept.find((f) => f.id === activeId.value) || kept[Math.min(kept.length - 1, 0)]!
    activeId.value = nextActive.id
    selectedIds.value = [nextActive.id]
  }

  function toEncodeFrames(): EncodeAnimatedFrame[] {
    return frames.value.map((f) => ({
      rgba: f.rgba,
      width: f.width,
      height: f.height,
      delayMs: f.delayMs,
    }))
  }

  async function encodeCurrent(): Promise<Blob> {
    if (!kind.value || !frames.value.length) throw new Error('无动画可导出')
    return encodeAnimated(kind.value, toEncodeFrames(), loop.value)
  }

  function mime(): string {
    return kind.value ? mimeForAnimatedKind(kind.value) : 'application/octet-stream'
  }

  /**
   * Always stop then start from the current active frame.
   * Awaits each `onFrame` before delaying / advancing so canvas swaps can't race.
   */
  function startPlay(onFrame: (frame: AnimationFrame) => void | Promise<void>) {
    stopPlayback()
    if (frames.value.length < 2) return
    const gen = playGen
    playing.value = true

    void (async () => {
      while (playing.value && gen === playGen && frames.value.length > 1) {
        const cur = activeFrame.value || frames.value[0]
        if (!cur) break
        try {
          await onFrame(cur)
        } catch {
          // Keep looping; a single failed swap shouldn't freeze playback.
        }
        if (!playing.value || gen !== playGen) break
        await sleep(cur.delayMs, gen)
        if (!playing.value || gen !== playGen) break

        const list = frames.value
        const curIdx = list.findIndex((f) => f.id === activeId.value)
        const nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % list.length
        const next = list[nextIdx]!
        activeId.value = next.id
        selectedIds.value = [next.id]
      }
      if (gen === playGen) {
        playing.value = false
      }
    })()
  }

  function togglePlay(onFrame: (frame: AnimationFrame) => void | Promise<void>) {
    if (playing.value) {
      stopPlayback()
      return
    }
    startPlay(onFrame)
  }

  /** Step active frame without baking; returns the new frame or null. */
  function stepFrame(delta: number): AnimationFrame | null {
    if (frames.value.length < 2) return null
    stopPlayback()
    const list = frames.value
    const curIdx = list.findIndex((f) => f.id === activeId.value)
    const base = curIdx < 0 ? 0 : curIdx
    const nextIdx = (base + delta + list.length) % list.length
    const next = list[nextIdx]!
    activeId.value = next.id
    selectedIds.value = [next.id]
    return next
  }

  /** Jump to absolute frame index (clamped); stops playback. */
  function jumpToIndex(index: number): AnimationFrame | null {
    if (!frames.value.length) return null
    stopPlayback()
    const nextIdx = Math.min(frames.value.length - 1, Math.max(0, Math.round(index)))
    const next = frames.value[nextIdx]!
    activeId.value = next.id
    selectedIds.value = [next.id]
    return next
  }

  const activeFrameIndex = computed(() => {
    if (!activeId.value) return -1
    return frames.value.findIndex((f) => f.id === activeId.value)
  })

  return {
    kind,
    loop,
    frames,
    selectedIds,
    activeId,
    playing,
    canvasDirty,
    active,
    frameCount,
    activeFrame,
    activeFrameIndex,
    selectedFrames,
    selectionDelayMs,
    markCanvasDirty,
    clearCanvasDirty,
    clearFrames,
    loadFromDecoded,
    loadFromBlob,
    setLoop,
    setDelayForSelection,
    select,
    setSelection,
    reorder,
    writePixelsToIds,
    replaceFramesFromBatch,
    ensureFrameSurface,
    warmSurfacesAround,
    bakeBlobToIds,
    bakeBlobToSelection,
    duplicateSelection,
    addBlankFrame,
    addFromBlob,
    removeSelection,
    toEncodeFrames,
    encodeCurrent,
    mime,
    stopPlayback,
    togglePlay,
    startPlay,
    stepFrame,
    jumpToIndex,
  }
})
