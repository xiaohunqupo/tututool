/** One-click optimize presets (text / portrait / drawing). */

import type { FilterOp } from '@/utils/filterPresets'
import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'

export type OptimizeTab = 'text' | 'portrait' | 'drawing'

export type OptimizePreset = {
  id: string
  tab: OptimizeTab
  /** i18n key */
  labelKey: string
  /** Fabric ops; empty when disabled. */
  ops: FilterOp[]
  /** CSS filter for text-tab thumbnail preview. */
  cssPreview?: string
  /** Icon for portrait / drawing tiles. */
  icon?: ToolSvgName
  disabled?: boolean
}

/** Sharpen kernel for line enhancement. */
const SHARPEN_MATRIX = [0, -1, 0, -1, 5, -1, 0, -1, 0]

export const OPTIMIZE_TABS: {
  id: OptimizeTab
  labelKey: string
}[] = [
  { id: 'text', labelKey: 'optimize.tab.text' },
  { id: 'portrait', labelKey: 'optimize.tab.portrait' },
  { id: 'drawing', labelKey: 'optimize.tab.drawing' },
]

export const OPTIMIZE_PRESETS: OptimizePreset[] = [
  // —— 文本 ——
  {
    id: 'text-soft',
    tab: 'text',
    labelKey: 'optimize.preset.textSoft',
    ops: [
      { type: 'Blur', value: 0.12 },
      { type: 'Brightness', value: 0.04 },
    ],
    cssPreview: 'blur(0.6px) brightness(1.04)',
  },
  {
    id: 'text-bright',
    tab: 'text',
    labelKey: 'optimize.preset.textBright',
    ops: [{ type: 'Brightness', value: 0.22 }],
    cssPreview: 'brightness(1.28)',
  },
  {
    id: 'text-bw',
    tab: 'text',
    labelKey: 'optimize.preset.textBw',
    ops: [
      { type: 'Grayscale' },
      { type: 'Contrast', value: 0.45 },
      { type: 'Brightness', value: 0.06 },
    ],
    cssPreview: 'grayscale(1) contrast(1.55) brightness(1.06)',
  },
  {
    id: 'text-gray',
    tab: 'text',
    labelKey: 'optimize.preset.textGray',
    ops: [
      { type: 'Grayscale' },
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: 0.12 },
    ],
    cssPreview: 'grayscale(1) brightness(1.1) contrast(1.12)',
  },

  // —— 人像 ——
  {
    id: 'portrait-beauty',
    tab: 'portrait',
    labelKey: 'optimize.preset.portraitBeauty',
    ops: [],
    icon: 'optimizeBeauty',
    disabled: true,
  },
  {
    id: 'portrait-skin',
    tab: 'portrait',
    labelKey: 'optimize.preset.portraitSkin',
    ops: [],
    icon: 'optimizeSkin',
    disabled: true,
  },
  {
    id: 'portrait-colorize',
    tab: 'portrait',
    labelKey: 'optimize.preset.portraitColorize',
    ops: [],
    icon: 'optimizeColorize',
    disabled: true,
  },
  {
    id: 'portrait-bright',
    tab: 'portrait',
    labelKey: 'optimize.preset.portraitBright',
    ops: [{ type: 'Brightness', value: 0.2 }],
    icon: 'optimizeBright',
  },

  // —— 图纸 ——
  {
    id: 'drawing-line',
    tab: 'drawing',
    labelKey: 'optimize.preset.drawingLine',
    ops: [
      { type: 'Convolute', matrix: SHARPEN_MATRIX },
      { type: 'Contrast', value: 0.12 },
    ],
    icon: 'optimizeLine',
  },
  {
    id: 'drawing-color',
    tab: 'drawing',
    labelKey: 'optimize.preset.drawingColor',
    ops: [
      { type: 'Saturation', value: 0.28 },
      { type: 'Vibrance', value: 0.22 },
    ],
    icon: 'optimizeColor',
  },
  {
    id: 'drawing-moire',
    tab: 'drawing',
    labelKey: 'optimize.preset.drawingMoire',
    ops: [],
    icon: 'optimizeMoire',
    disabled: true,
  },
  {
    id: 'drawing-denoise',
    tab: 'drawing',
    labelKey: 'optimize.preset.drawingDenoise',
    ops: [],
    icon: 'optimizeDenoise',
    disabled: true,
  },
]

export function optimizePresetsByTab(tab: OptimizeTab): OptimizePreset[] {
  return OPTIMIZE_PRESETS.filter((p) => p.tab === tab)
}

export function getOptimizePreset(id: string): OptimizePreset | undefined {
  return OPTIMIZE_PRESETS.find((p) => p.id === id)
}

/** Enabled presets with real ops can expose intensity in the detail section. */
export function optimizeSupportsDetails(preset: OptimizePreset | undefined): boolean {
  return Boolean(preset && !preset.disabled && preset.ops.length > 0)
}
