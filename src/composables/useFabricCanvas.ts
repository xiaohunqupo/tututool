import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import {
  Canvas,
  FabricImage,
  PencilBrush,
  Rect,
  Circle,
  Triangle,
  IText,
  Line,
  Path,
  Polygon,
  filters,
  type FabricObject,
} from 'fabric'
import { useEditorStore } from '@/stores/editor'
import { useWorkspaceStore } from '@/stores/workspace'
import { createHistory, type HistoryApi } from '@/composables/useHistory'
import type { ExportFormat } from '@/types'
import { canvasToBlob } from '@/composables/useImageIO'

export interface FabricCanvasApi {
  canvas: Ref<Canvas | null>
  history: HistoryApi
  mount: (el: HTMLCanvasElement) => void
  loadFromUrl: (url: string) => Promise<void>
  setInteractive: (enabled: boolean) => void
  fitToView: () => void
  setZoom: (zoom: number, center?: boolean) => void
  applyToolEffects: () => void
  flip: (axis: 'x' | 'y') => void
  rotateBy: (deg: number) => void
  setAngle: (deg: number) => void
  resizeImage: (w: number, h: number) => Promise<void>
  startCrop: () => void
  applyCrop: () => Promise<void>
  cancelCrop: () => void
  addText: () => void
  addShape: () => void
  addIcon: (kind?: 'star' | 'heart' | 'location' | 'arrow' | 'polygon') => Promise<void>
  styleActiveText: (patch: Record<string, unknown>) => void
  applyFilter: (name: string, value?: number) => void
  clearFilters: () => void
  deleteActive: () => void
  exportBlob: (mime: ExportFormat, quality?: number) => Promise<Blob>
  getMainImage: () => FabricImage | null
  dispose: () => void
}

let cropRect: Rect | null = null

export function useFabricCanvas(containerRef: Ref<HTMLElement | null>): FabricCanvasApi {
  const canvasRef = shallowRef<Canvas | null>(null)
  const workspace = useWorkspaceStore()
  const editor = useEditorStore()
  const history = createHistory(() => canvasRef.value)

  function getMainImage() {
    const canvas = canvasRef.value
    if (!canvas) return null
    return (canvas.getObjects().find((o) => (o as FabricObject & { ttMain?: boolean }).ttMain) ||
      null) as FabricImage | null
  }

  function mount(el: HTMLCanvasElement) {
    dispose()
    const canvas = new Canvas(el, {
      preserveObjectStacking: true,
      selection: false,
      backgroundColor: 'transparent',
      // Document canvas starts tiny; loadFromUrl sets real image size.
      width: 1,
      height: 1,
    })
    canvasRef.value = canvas
    const brush = new PencilBrush(canvas)
    brush.color = editor.brushColor
    brush.width = editor.brushWidth
    canvas.freeDrawingBrush = brush

    canvas.on('object:modified', () => {
      history.push()
      workspace.markDirty()
    })
    canvas.on('path:created', () => {
      history.push()
      workspace.markDirty()
    })

    window.addEventListener('resize', onViewportResize)
  }

  function onViewportResize() {
    if (!workspace.hasImage) return
    fitToView()
  }

  function syncDocumentSize(width: number, height: number) {
    const canvas = canvasRef.value
    if (!canvas) return
    canvas.setDimensions({ width, height })
    workspace.setCanvasSize(width, height)
  }

  function setInteractive(enabled: boolean) {
    const canvas = canvasRef.value
    if (!canvas) return
    canvas.selection = enabled
    canvas.skipTargetFind = !enabled
    canvas.getObjects().forEach((obj) => {
      const isMain = (obj as FabricObject & { ttMain?: boolean }).ttMain
      if (isMain) {
        // Document bitmap stays locked; editing happens with overlays/tools.
        obj.selectable = false
        obj.evented = false
        obj.hasControls = false
        return
      }
      obj.selectable = enabled
      obj.evented = enabled
    })
    if (!enabled) {
      canvas.isDrawingMode = false
      canvas.discardActiveObject()
    }
    canvas.requestRenderAll()
  }

  async function loadFromUrl(url: string) {
    const canvas = canvasRef.value
    if (!canvas) return
    canvas.clear()
    cropRect = null
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' })
    const width = img.width || 1
    const height = img.height || 1
    ;(img as FabricObject & { ttMain?: boolean }).ttMain = true
    img.set({
      selectable: false,
      evented: false,
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    syncDocumentSize(width, height)
    canvas.add(img)
    // Keep document image under overlays
    canvas.sendObjectToBack(img)
    fitToView()
    history.reset(JSON.stringify(canvas.toJSON()))
    history.push()
  }

  function fitToView() {
    const box = containerRef.value
    const width = workspace.canvasWidth || canvasRef.value?.getWidth() || 0
    const height = workspace.canvasHeight || canvasRef.value?.getHeight() || 0
    if (!box || !width || !height) return
    const pad = 72
    const availW = Math.max(120, box.clientWidth - pad)
    const availH = Math.max(120, box.clientHeight - pad)
    const scale = Math.min(availW / width, availH / height, 1)
    workspace.setZoom(scale, 'fit')
    canvasRef.value?.requestRenderAll()
  }

  function setZoom(zoom: number, _center = true) {
    const z = Math.min(8, Math.max(0.05, zoom))
    workspace.setZoom(z, 'viewport')
    canvasRef.value?.requestRenderAll()
  }

  function applyToolEffects() {
    const canvas = canvasRef.value
    if (!canvas) return
    const tool = editor.activeTool
    canvas.isDrawingMode = tool === 'draw' && editor.drawMode === 'free'
    if (canvas.freeDrawingBrush) {
      canvas.freeDrawingBrush.color = editor.brushColor
      canvas.freeDrawingBrush.width = editor.brushWidth
    }
    if (tool !== 'crop') cancelCrop()
  }

  function flip(axis: 'x' | 'y') {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    if (axis === 'x') img.set('flipX', !img.flipX)
    else img.set('flipY', !img.flipY)
    img.set({ left: 0, top: 0, originX: 'left', originY: 'top' })
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function fitMainToDocument() {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img) return
    img.setCoords()
    const bound = img.getBoundingRect()
    const width = Math.max(1, Math.ceil(bound.width))
    const height = Math.max(1, Math.ceil(bound.height))
    syncDocumentSize(width, height)
    img.set({
      left: width / 2,
      top: height / 2,
      originX: 'center',
      originY: 'center',
    })
    workspace.updateMeta({ width, height })
    canvas.requestRenderAll()
    fitToView()
  }

  function rotateBy(deg: number) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    img.set({
      originX: 'center',
      originY: 'center',
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
    })
    img.rotate((img.angle || 0) + deg)
    fitMainToDocument()
    history.push()
    workspace.markDirty()
  }

  function setAngle(deg: number) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    img.set({
      originX: 'center',
      originY: 'center',
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      angle: deg,
    })
    fitMainToDocument()
    history.push()
    workspace.markDirty()
  }

  async function resizeImage(w: number, h: number) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    img.set({
      scaleX: w / (img.width || w),
      scaleY: h / (img.height || h),
      left: 0,
      top: 0,
      originX: 'left',
      originY: 'top',
    })
    // Bake scale into document size for a true canvas resize feel
    const dataUrl = img.toDataURL({ format: 'png' })
    const next = await FabricImage.fromURL(dataUrl)
    ;(next as FabricObject & { ttMain?: boolean }).ttMain = true
    next.set({
      selectable: false,
      evented: false,
      originX: 'left',
      originY: 'top',
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    })
    canvas.remove(img)
    syncDocumentSize(w, h)
    canvas.add(next)
    canvas.sendObjectToBack(next)
    fitToView()
    history.push()
    workspace.markDirty()
    workspace.updateMeta({ width: Math.round(w), height: Math.round(h) })
  }

  function startCrop() {
    const canvas = canvasRef.value
    if (!canvas) return
    cancelCrop()
    const cw = canvas.getWidth()
    const ch = canvas.getHeight()
    cropRect = new Rect({
      left: cw * 0.1,
      top: ch * 0.1,
      width: cw * 0.8,
      height: ch * 0.8,
      fill: 'rgba(0,82,217,0.15)',
      stroke: '#0052d9',
      strokeWidth: 1 / Math.max(workspace.zoom, 0.01),
      cornerColor: '#0052d9',
      transparentCorners: false,
      objectCaching: false,
    })
    ;(cropRect as FabricObject & { ttCrop?: boolean }).ttCrop = true
    canvas.add(cropRect)
    canvas.setActiveObject(cropRect)
    canvas.requestRenderAll()
  }

  async function applyCrop() {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas || !img || !cropRect) return
    const left = Math.max(0, cropRect.left || 0)
    const top = Math.max(0, cropRect.top || 0)
    const width = Math.max(1, cropRect.getScaledWidth())
    const height = Math.max(1, cropRect.getScaledHeight())
    img.set({
      cropX: left,
      cropY: top,
      width,
      height,
      left: 0,
      top: 0,
      originX: 'left',
      originY: 'top',
      scaleX: 1,
      scaleY: 1,
    })
    cancelCrop()
    syncDocumentSize(width, height)
    workspace.updateMeta({ width: Math.round(width), height: Math.round(height) })
    fitToView()
    history.push()
    workspace.markDirty()
  }

  function cancelCrop() {
    const canvas = canvasRef.value
    if (!canvas || !cropRect) return
    canvas.remove(cropRect)
    cropRect = null
    canvas.requestRenderAll()
  }

  function addText() {
    const canvas = canvasRef.value
    if (!canvas) return
    const text = new IText('双击编辑文字', {
      fill: editor.textColor,
      fontSize: editor.textSize,
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      originX: 'center',
      originY: 'center',
    })
    canvas.add(text)
    canvas.setActiveObject(text)
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function addShape() {
    const canvas = canvasRef.value
    if (!canvas) return
    const common = {
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      originX: 'center' as const,
      originY: 'center' as const,
      fill: editor.shapeFill,
      stroke: editor.shapeStroke,
      strokeWidth: editor.shapeStrokeWidth,
    }
    let shape: FabricObject
    if (editor.shapeType === 'circle') shape = new Circle({ ...common, radius: 60 })
    else if (editor.shapeType === 'triangle')
      shape = new Triangle({ ...common, width: 120, height: 120 })
    else shape = new Rect({ ...common, width: 140, height: 100 })
    canvas.add(shape)
    canvas.setActiveObject(shape)
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  async function addIcon(kind: 'star' | 'heart' | 'location' | 'arrow' | 'polygon' = 'star') {
    const canvas = canvasRef.value
    if (!canvas) return
    const common = {
      fill: editor.shapeFill,
      left: canvas.getWidth() / 2,
      top: canvas.getHeight() / 2,
      originX: 'center' as const,
      originY: 'center' as const,
      scaleX: 1.2,
      scaleY: 1.2,
    }
    let obj: FabricObject
    if (kind === 'heart') {
      obj = new Path(
        'M 12 21 S 2 15.5 2.5 9.5 A 5.5 5.5 0 0 1 12 6.5 A 5.5 5.5 0 0 1 21.5 9.5 C 22 15.5 12 21 12 21 Z',
        common,
      )
    } else if (kind === 'location') {
      obj = new Path(
        'M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12zm0-9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
        common,
      )
    } else if (kind === 'arrow') {
      obj = new Path('M4 12 H16 M12 6 L18 12 L12 18', {
        ...common,
        fill: '',
        stroke: editor.shapeFill,
        strokeWidth: 3,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
      })
    } else if (kind === 'polygon') {
      obj = new Polygon(
        [
          { x: 50, y: 0 },
          { x: 100, y: 38 },
          { x: 82, y: 100 },
          { x: 18, y: 100 },
          { x: 0, y: 38 },
        ],
        common,
      )
    } else {
      obj = new Polygon(
        [
          { x: 50, y: 0 },
          { x: 61, y: 35 },
          { x: 98, y: 35 },
          { x: 68, y: 57 },
          { x: 79, y: 91 },
          { x: 50, y: 70 },
          { x: 21, y: 91 },
          { x: 32, y: 57 },
          { x: 2, y: 35 },
          { x: 39, y: 35 },
        ],
        common,
      )
    }
    canvas.add(obj)
    canvas.setActiveObject(obj)
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function styleActiveText(patch: Record<string, unknown>) {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObject()
    if (!active || active.type !== 'i-text') return
    active.set(patch)
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function applyFilter(name: string, value = 0) {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    const map: Record<string, () => unknown> = {
      Grayscale: () => new filters.Grayscale(),
      Invert: () => new filters.Invert(),
      Sepia: () => new filters.Sepia(),
      Brightness: () => new filters.Brightness({ brightness: value }),
      Contrast: () => new filters.Contrast({ contrast: value }),
      Noise: () => new filters.Noise({ noise: Math.round(value * 400) }),
      Pixelate: () => new filters.Pixelate({ blocksize: Math.max(2, Math.round(value * 20)) }),
      Blur: () => new filters.Blur({ blur: Math.max(0, value) }),
      Saturation: () => new filters.Saturation({ saturation: value }),
    }
    const factory = map[name]
    if (!factory) return
    const list = (img.filters || []).filter((f) => f && (f as { type?: string }).type !== name)
    list.push(factory() as (typeof list)[number])
    img.filters = list
    img.applyFilters()
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function clearFilters() {
    const img = getMainImage()
    const canvas = canvasRef.value
    if (!img || !canvas) return
    img.filters = []
    img.applyFilters()
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  function deleteActive() {
    const canvas = canvasRef.value
    if (!canvas) return
    const active = canvas.getActiveObjects()
    active.forEach((obj) => {
      if ((obj as FabricObject & { ttMain?: boolean }).ttMain) return
      if ((obj as FabricObject & { ttCrop?: boolean }).ttCrop) return
      canvas.remove(obj)
    })
    canvas.discardActiveObject()
    canvas.requestRenderAll()
    history.push()
    workspace.markDirty()
  }

  async function exportBlob(mime: ExportFormat, quality = 0.92) {
    const canvas = canvasRef.value
    const img = getMainImage()
    if (!canvas) throw new Error('画布未就绪')
    // Export objects bounds
    const multiplier = 1
    const dataUrl = canvas.toDataURL({
      format: mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpeg',
      quality,
      multiplier,
      enableRetinaScaling: true,
    })
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    void img
    void canvasToBlob
    return blob
  }

  function dispose() {
    window.removeEventListener('resize', onViewportResize)
    canvasRef.value?.dispose()
    canvasRef.value = null
    cropRect = null
  }

  watch(
    () => [editor.activeTool, editor.drawMode, editor.brushColor, editor.brushWidth],
    () => applyToolEffects(),
  )

  watch(
    () => [editor.activeTool, editor.drawMode] as const,
    ([tool, mode]) => {
      const canvas = canvasRef.value
      if (!canvas) return
      canvas.off('mouse:down')
      canvas.off('mouse:move')
      canvas.off('mouse:up')
      if (tool === 'draw' && mode === 'line') {
        let line: Line | null = null
        canvas.on('mouse:down', (opt) => {
          const p = canvas.getScenePoint(opt.e)
          line = new Line([p.x, p.y, p.x, p.y], {
            stroke: editor.brushColor,
            strokeWidth: editor.brushWidth,
            selectable: true,
          })
          canvas.add(line)
        })
        canvas.on('mouse:move', (opt) => {
          if (!line) return
          const p = canvas.getScenePoint(opt.e)
          line.set({ x2: p.x, y2: p.y })
          canvas.requestRenderAll()
        })
        canvas.on('mouse:up', () => {
          if (line) {
            history.push()
            workspace.markDirty()
          }
          line = null
        })
      }
    },
  )

  onBeforeUnmount(() => dispose())

  return {
    canvas: canvasRef,
    history,
    mount,
    loadFromUrl,
    setInteractive,
    fitToView,
    setZoom,
    applyToolEffects,
    flip,
    rotateBy,
    setAngle,
    resizeImage,
    startCrop,
    applyCrop,
    cancelCrop,
    addText,
    addShape,
    addIcon,
    styleActiveText,
    applyFilter,
    clearFilters,
    deleteActive,
    exportBlob,
    getMainImage,
    dispose,
  }
}
