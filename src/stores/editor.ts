import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { EditorTool } from '@/types'

export const useEditorStore = defineStore('editor', () => {
  const activeTool = ref<EditorTool>(null)
  const brushColor = ref('#e34d59')
  const brushWidth = ref(4)
  const drawMode = ref<'free' | 'line'>('free')
  const shapeType = ref<'rect' | 'circle' | 'triangle'>('rect')
  const shapeFill = ref('#0052d9')
  const shapeStroke = ref('#ffffff')
  const shapeStrokeWidth = ref(2)
  const textColor = ref('#ffffff')
  const textSize = ref(36)
  const canUndo = ref(false)
  const canRedo = ref(false)

  function setTool(tool: EditorTool) {
    if (tool === null) {
      activeTool.value = null
      return
    }
    activeTool.value = activeTool.value === tool ? null : tool
  }

  return {
    activeTool,
    brushColor,
    brushWidth,
    drawMode,
    shapeType,
    shapeFill,
    shapeStroke,
    shapeStrokeWidth,
    textColor,
    textSize,
    canUndo,
    canRedo,
    setTool,
  }
})
