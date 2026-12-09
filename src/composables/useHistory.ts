import type { Canvas } from 'fabric'
import { useEditorStore } from '@/stores/editor'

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
]

export function createHistory(
  getCanvas: () => Canvas | null,
  opts?: { onRestore?: () => void },
) {
  const undoStack: string[] = []
  const redoStack: string[] = []
  let locked = false

  function syncFlags() {
    const editor = useEditorStore()
    editor.canUndo = undoStack.length > 1
    editor.canRedo = redoStack.length > 0
  }

  function snapshot(canvas: Canvas) {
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
    await canvas.loadFromJSON(json)
    canvas.requestRenderAll()
    locked = false
    syncFlags()
    opts?.onRestore?.()
  }

  async function undo() {
    if (undoStack.length <= 1) return
    const current = undoStack.pop()
    if (current) redoStack.push(current)
    const prev = undoStack[undoStack.length - 1]
    if (prev) await restore(prev)
  }

  async function redo() {
    const next = redoStack.pop()
    if (!next) return
    undoStack.push(next)
    await restore(next)
  }

  function reset(seed?: string) {
    undoStack.length = 0
    redoStack.length = 0
    if (seed) undoStack.push(seed)
    syncFlags()
  }

  return { push, undo, redo, reset, syncFlags, snapshot }
}

export type HistoryApi = ReturnType<typeof createHistory>
