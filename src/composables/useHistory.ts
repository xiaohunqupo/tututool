import type { Canvas } from 'fabric'

const MAX = 40

/** Custom object flags that must survive undo / redo. */
const HISTORY_PROPS = [
  'ttMain',
  'ttAnnotateKind',
  'ttSticker',
  'ttStickerRemovedBg',
  'ttStickerBgColor',
  'ttStickerShape',
  'ttStickerCornerRadius',
  'ttStickerFill',
  'ttPdfSourceId',
]

export type HistoryFlags = { canUndo: boolean; canRedo: boolean }

export type HistoryCanvas = Pick<Canvas, 'toObject' | 'loadFromJSON' | 'requestRenderAll'>

export function createHistory(
  getCanvas: () => HistoryCanvas | null,
  opts?: {
    onRestore?: () => void
    onFlags?: (flags: HistoryFlags) => void
  },
) {
  const undoStack: string[] = []
  const redoStack: string[] = []
  let locked = false
  /** Serialize undo/redo so rapid Ctrl+Z cannot interleave restores. */
  let queue: Promise<void> = Promise.resolve()

  function syncFlags() {
    opts?.onFlags?.({
      canUndo: undoStack.length > 1,
      canRedo: redoStack.length > 0,
    })
  }

  function snapshot(canvas: HistoryCanvas) {
    return JSON.stringify(canvas.toObject(HISTORY_PROPS))
  }

  async function push() {
    const canvas = getCanvas()
    if (!canvas || locked) return
    const json = snapshot(canvas)
    const last = undoStack[undoStack.length - 1]
    if (last === json) return
    undoStack.push(json)
    if (undoStack.length > MAX) undoStack.shift()
    redoStack.length = 0
    syncFlags()
  }

  async function restore(json: string) {
    const canvas = getCanvas()
    if (!canvas) return
    locked = true
    try {
      await canvas.loadFromJSON(json)
      canvas.requestRenderAll()
    } finally {
      locked = false
    }
    syncFlags()
    opts?.onRestore?.()
  }

  function enqueue(op: () => Promise<void>) {
    const run = queue.then(op, op)
    // Keep the chain alive even if an op throws.
    queue = run.catch(() => undefined)
    return run
  }

  async function undo() {
    return enqueue(async () => {
      if (undoStack.length <= 1) return
      const current = undoStack.pop()
      if (current) redoStack.push(current)
      const prev = undoStack[undoStack.length - 1]
      if (prev) await restore(prev)
      else syncFlags()
    })
  }

  async function redo() {
    return enqueue(async () => {
      const next = redoStack.pop()
      if (!next) return
      undoStack.push(next)
      await restore(next)
    })
  }

  function reset(seed?: string) {
    undoStack.length = 0
    redoStack.length = 0
    if (seed) undoStack.push(seed)
    syncFlags()
  }

  /** Test / debug helpers — stack depths without exposing internals. */
  function depths() {
    return { undo: undoStack.length, redo: redoStack.length }
  }

  return { push, undo, redo, reset, snapshot, depths }
}

export type HistoryApi = ReturnType<typeof createHistory>
