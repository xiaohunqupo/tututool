import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { AnnotateLayout, AnnotateSticker, EditorTool, StickerShape } from '@/types'

export const useEditorStore = defineStore('editor', () => {
  const activeTool = ref<EditorTool>(null)
  const annotateLayout = ref<AnnotateLayout>('select')
  /**
   * Detail toolbar follows the selected annotation when set.
   * `null` → fall back to armed layout (or hide when layout is `select`).
   */
  const selectedDetailLayout = ref<AnnotateLayout | null>(null)
  const activeFilterPreset = ref('original')
  const activeCommonPreset = ref('')
  const brushColor = ref('#e34d59')
  const brushWidth = ref(4)
  const brushStrokeStyle = ref<'solid' | 'dashed' | 'dotted'>('solid')
  /** Shared artistic brush params (only shown for layouts that use them). */
  const brushOpacity = ref(70)
  const brushHardness = ref(70)
  const brushDensity = ref(55)
  /** Paint-bucket fill tolerance 0–100 (maps to RGB distance). */
  const fillTolerance = ref(24)
  const drawMode = ref<'free' | 'line'>('free')
  const shapeType = ref<'rect' | 'circle' | 'triangle'>('rect')
  const shapeFill = ref('#e34d59')
  const shapeStroke = ref('#e34d59')
  const shapeStrokeWidth = ref(4)
  const shapeStrokeStyle = ref<'solid' | 'dashed' | 'dotted'>('solid')
  const shapeCornerRadius = ref(0)
  const textColor = ref('#e34d59')
  const textSize = ref(28)
  const textFontFamily = ref('Microsoft YaHei')
  const textBold = ref(false)
  const textItalic = ref(false)
  const textUnderline = ref(false)
  const textAlign = ref<'left' | 'center' | 'right'>('left')
  const textLineHeight = ref(1.2)
  const textBackground = ref('')
  const textStroke = ref('#e34d59')
  const textStrokeWidth = ref(0)
  /** Imported sticker images for the annotate 贴图 strip (session). */
  const stickerPalette = ref<AnnotateSticker[]>([])
  const activeStickerId = ref<string | null>(null)
  /** Defaults / tools for sticker appearance (detail toolbar). */
  const stickerOpacity = ref(100)
  const stickerFill = ref('')
  const stickerShape = ref<StickerShape>('rect')
  const stickerCornerRadius = ref(16)
  /** Nested sticker edit layer (贴图编辑页). */
  const stickerEditing = ref(false)
  const canUndo = ref(false)
  const canRedo = ref(false)
  /** Bumped after panel Apply so local tool UI can reset (tone sliders, etc.). */
  const panelApplyEpoch = ref(0)

  function bumpPanelApplyEpoch() {
    panelApplyEpoch.value += 1
  }

  function setAnnotateLayout(layout: AnnotateLayout) {
    annotateLayout.value = layout
    // Arming a tool clears selection-driven details; canvas selection is discarded by the panel.
    selectedDetailLayout.value = null
    // Leaving stamp mode must clear palette highlight (select tool alone is not enough).
    if (layout !== 'sticker') {
      activeStickerId.value = null
      stickerEditing.value = false
    }
    if (layout === 'free' || layout === 'line') {
      drawMode.value = layout
    } else if (layout === 'rect' || layout === 'circle' || layout === 'triangle') {
      shapeType.value = layout
    }
  }

  function setActiveSticker(id: string | null) {
    activeStickerId.value = id
    if (id) annotateLayout.value = 'sticker'
    else if (annotateLayout.value === 'sticker') annotateLayout.value = 'select'
  }

  /** Leave sticker stamp mode and return to select. */
  function cancelStickerMode() {
    activeStickerId.value = null
    stickerEditing.value = false
    annotateLayout.value = 'select'
  }

  function addStickerToPalette(sticker: AnnotateSticker) {
    stickerPalette.value = [...stickerPalette.value, sticker]
    activeStickerId.value = sticker.id
    annotateLayout.value = 'sticker'
  }

  /** Append a sticker thumb without entering stamp-follow mode (e.g. cutout). */
  function appendStickerToPalette(sticker: AnnotateSticker) {
    stickerPalette.value = [...stickerPalette.value, sticker]
  }

  /** Clear session sticker strip; revoke blob URLs and leave stamp mode. */
  function clearStickerPalette() {
    for (const item of stickerPalette.value) {
      if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
    }
    stickerPalette.value = []
    cancelStickerMode()
  }

  function beginStickerEdit() {
    stickerEditing.value = true
    annotateLayout.value = 'sticker'
  }

  function endStickerEdit() {
    stickerEditing.value = false
  }

  function setTool(tool: EditorTool) {
    if (tool === null) {
      activeTool.value = null
      stickerEditing.value = false
      return
    }
    const prev = activeTool.value
    activeTool.value = activeTool.value === tool ? null : tool
    if (activeTool.value !== 'annotate') stickerEditing.value = false
    // 常用 reuses annotateLayout for quick-add; enter disarmed so annotate leftovers don't stick.
    if (activeTool.value === 'common' && prev !== 'common') {
      setAnnotateLayout('select')
    }
  }

  return {
    activeTool,
    annotateLayout,
    selectedDetailLayout,
    activeFilterPreset,
    activeCommonPreset,
    brushColor,
    brushWidth,
    brushStrokeStyle,
    brushOpacity,
    brushHardness,
    brushDensity,
    fillTolerance,
    drawMode,
    shapeType,
    shapeFill,
    shapeStroke,
    shapeStrokeWidth,
    shapeStrokeStyle,
    shapeCornerRadius,
    textColor,
    textSize,
    textFontFamily,
    textBold,
    textItalic,
    textUnderline,
    textAlign,
    textLineHeight,
    textBackground,
    textStroke,
    textStrokeWidth,
    stickerPalette,
    activeStickerId,
    stickerOpacity,
    stickerFill,
    stickerShape,
    stickerCornerRadius,
    stickerEditing,
    canUndo,
    canRedo,
    panelApplyEpoch,
    bumpPanelApplyEpoch,
    setAnnotateLayout,
    setActiveSticker,
    cancelStickerMode,
    addStickerToPalette,
    appendStickerToPalette,
    clearStickerPalette,
    beginStickerEdit,
    endStickerEdit,
    setTool,
  }
})
