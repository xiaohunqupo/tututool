import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { AnnotateLayout, EditorTool } from '@/types'

export const useEditorStore = defineStore('editor', () => {
  const activeTool = ref<EditorTool>(null)
  const annotateLayout = ref<AnnotateLayout>('text')
  const activeFilterPreset = ref('original')
  const activeOptimizePreset = ref('')
  const optimizeTab = ref<'text' | 'portrait' | 'drawing'>('text')
  const brushColor = ref('#e34d59')
  const brushWidth = ref(4)
  const brushStrokeStyle = ref<'solid' | 'dashed' | 'dotted'>('solid')
  const brushOpacity = ref(1)
  const drawMode = ref<'free' | 'line'>('free')
  const shapeType = ref<'rect' | 'circle' | 'triangle'>('rect')
  const shapeFill = ref('#e34d59')
  const shapeStroke = ref('#e34d59')
  const shapeStrokeWidth = ref(4)
  const shapeStrokeStyle = ref<'solid' | 'dashed' | 'dotted'>('solid')
  const shapeOpacity = ref(1)
  const shapeCornerRadius = ref(0)
  const textColor = ref('#e34d59')
  const textSize = ref(28)
  const textFontFamily = ref('Microsoft YaHei')
  const textBold = ref(false)
  const textItalic = ref(false)
  const textUnderline = ref(false)
  const textAlign = ref<'left' | 'center' | 'right'>('left')
  const textLineHeight = ref(1.2)
  const textOpacity = ref(1)
  const textBackground = ref('')
  const textStroke = ref('#e34d59')
  const textStrokeWidth = ref(0)
  const canUndo = ref(false)
  const canRedo = ref(false)

  function setAnnotateLayout(layout: AnnotateLayout) {
    annotateLayout.value = layout
    if (layout === 'free' || layout === 'line') {
      drawMode.value = layout
    } else if (layout === 'rect' || layout === 'circle' || layout === 'triangle') {
      shapeType.value = layout
    }
  }

  function setOptimizeTab(tab: 'text' | 'portrait' | 'drawing') {
    optimizeTab.value = tab
  }

  function setTool(tool: EditorTool) {
    if (tool === null) {
      activeTool.value = null
      return
    }
    activeTool.value = activeTool.value === tool ? null : tool
  }

  return {
    activeTool,
    annotateLayout,
    activeFilterPreset,
    activeOptimizePreset,
    optimizeTab,
    setOptimizeTab,
    brushColor,
    brushWidth,
    brushStrokeStyle,
    brushOpacity,
    drawMode,
    shapeType,
    shapeFill,
    shapeStroke,
    shapeStrokeWidth,
    shapeStrokeStyle,
    shapeOpacity,
    shapeCornerRadius,
    textColor,
    textSize,
    textFontFamily,
    textBold,
    textItalic,
    textUnderline,
    textAlign,
    textLineHeight,
    textOpacity,
    textBackground,
    textStroke,
    textStrokeWidth,
    canUndo,
    canRedo,
    setAnnotateLayout,
    setTool,
  }
})
