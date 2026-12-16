/** Declarative filter presets for the color / filter panel. */

export type FilterOp =
  | { type: 'Grayscale' }
  | { type: 'Sepia' }
  | { type: 'Invert' }
  | { type: 'BlackWhite' }
  | { type: 'Vintage' }
  | { type: 'Kodachrome' }
  | { type: 'Polaroid' }
  | { type: 'Brownie' }
  | { type: 'Technicolor' }
  | { type: 'Brightness'; value: number }
  | { type: 'Contrast'; value: number }
  | { type: 'Saturation'; value: number }
  | { type: 'Vibrance'; value: number }
  | { type: 'HueRotation'; value: number }
  | { type: 'Gamma'; value: [number, number, number] }
  | { type: 'Noise'; value: number }
  | { type: 'Blur'; value: number }
  | { type: 'Pixelate'; value: number }
  | { type: 'ColorMatrix'; matrix: number[] }
  | { type: 'Convolute'; matrix: number[] }

export type FilterCategory =
  | 'basic'
  | 'film'
  | 'text'
  | 'portrait'
  | 'drawing'
  | 'landscape'
  | 'food'
  | 'creative'

export type FilterPreset = {
  id: string
  /** i18n key under filter.preset.* */
  labelKey: string
  category: FilterCategory
  ops: FilterOp[]
  /** CSS filter used on the preview tile */
  cssPreview: string
  comingSoon?: boolean
}

/** Sharpen kernel for drawing line enhancement. */
const SHARPEN_MATRIX = [0, -1, 0, -1, 5, -1, 0, -1, 0]

export const FILTER_CATEGORIES: { id: FilterCategory; labelKey: string }[] = [
  { id: 'basic', labelKey: 'filter.cat.basic' },
  { id: 'film', labelKey: 'filter.cat.film' },
  { id: 'portrait', labelKey: 'filter.cat.portrait' },
  { id: 'text', labelKey: 'filter.cat.text' },
  { id: 'drawing', labelKey: 'filter.cat.drawing' },
  { id: 'landscape', labelKey: 'filter.cat.landscape' },
  { id: 'food', labelKey: 'filter.cat.food' },
  { id: 'creative', labelKey: 'filter.cat.creative' },
]

/** Shortcuts shown under 常用 → 滤镜. */
export const COMMON_FILTER_SHORTCUT_IDS = ['textBw', 'portraitBeauty'] as const

export const FILTER_PRESETS: FilterPreset[] = [
  // —— 基础 ——
  {
    id: 'original',
    labelKey: 'filter.preset.original',
    category: 'basic',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'natural',
    labelKey: 'filter.preset.natural',
    category: 'basic',
    ops: [
      { type: 'Brightness', value: 0.04 },
      { type: 'Contrast', value: 0.06 },
      { type: 'Saturation', value: 0.08 },
    ],
    cssPreview: 'brightness(1.04) contrast(1.06) saturate(1.1)',
  },
  {
    id: 'warm',
    labelKey: 'filter.preset.warm',
    category: 'basic',
    ops: [
      { type: 'HueRotation', value: -0.06 },
      { type: 'Brightness', value: 0.06 },
      { type: 'Saturation', value: 0.12 },
      { type: 'Vibrance', value: 0.15 },
    ],
    cssPreview: 'sepia(0.22) saturate(1.2) brightness(1.06)',
  },
  {
    id: 'cool',
    labelKey: 'filter.preset.cool',
    category: 'basic',
    ops: [
      { type: 'HueRotation', value: 0.12 },
      { type: 'Saturation', value: -0.08 },
      { type: 'Brightness', value: 0.02 },
    ],
    cssPreview: 'hue-rotate(18deg) saturate(0.92) brightness(1.02)',
  },
  {
    id: 'bw',
    labelKey: 'filter.preset.bw',
    category: 'basic',
    ops: [{ type: 'BlackWhite' }],
    cssPreview: 'grayscale(1) contrast(1.08)',
  },
  {
    id: 'faded',
    labelKey: 'filter.preset.faded',
    category: 'basic',
    ops: [
      { type: 'Brightness', value: 0.1 },
      { type: 'Contrast', value: -0.18 },
      { type: 'Saturation', value: -0.28 },
    ],
    cssPreview: 'brightness(1.1) contrast(0.82) saturate(0.7)',
  },
  {
    id: 'texture',
    labelKey: 'filter.preset.texture',
    category: 'basic',
    ops: [
      { type: 'Contrast', value: 0.18 },
      { type: 'Noise', value: 0.22 },
      { type: 'Saturation', value: -0.05 },
    ],
    cssPreview: 'contrast(1.2) saturate(0.95) brightness(1.02)',
  },
  {
    id: 'insWhite',
    labelKey: 'filter.preset.insWhite',
    category: 'basic',
    ops: [
      { type: 'Brightness', value: 0.14 },
      { type: 'Contrast', value: -0.08 },
      { type: 'Saturation', value: -0.12 },
      { type: 'Gamma', value: [1.1, 1.08, 1.12] },
    ],
    cssPreview: 'brightness(1.16) contrast(0.9) saturate(0.85)',
  },
  {
    id: 'vivid',
    labelKey: 'filter.preset.vivid',
    category: 'basic',
    ops: [
      { type: 'Saturation', value: 0.35 },
      { type: 'Vibrance', value: 0.25 },
      { type: 'Contrast', value: 0.12 },
    ],
    cssPreview: 'saturate(1.45) contrast(1.12)',
  },
  {
    id: 'soft',
    labelKey: 'filter.preset.soft',
    category: 'basic',
    ops: [
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: -0.1 },
      { type: 'Blur', value: 0.08 },
    ],
    cssPreview: 'brightness(1.08) contrast(0.9) blur(0.4px)',
  },
  {
    id: 'invert',
    labelKey: 'filter.preset.invert',
    category: 'basic',
    ops: [{ type: 'Invert' }],
    cssPreview: 'invert(1)',
  },
  {
    id: 'sepia',
    labelKey: 'filter.preset.sepia',
    category: 'basic',
    ops: [{ type: 'Sepia' }],
    cssPreview: 'sepia(1)',
  },

  // —— 胶片 ——
  {
    id: 'originalFilm',
    labelKey: 'filter.preset.original',
    category: 'film',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'vintage',
    labelKey: 'filter.preset.vintage',
    category: 'film',
    ops: [{ type: 'Vintage' }],
    cssPreview: 'sepia(0.45) contrast(0.95) saturate(0.85)',
  },
  {
    id: 'kodachrome',
    labelKey: 'filter.preset.kodachrome',
    category: 'film',
    ops: [{ type: 'Kodachrome' }],
    cssPreview: 'contrast(1.15) saturate(1.25) sepia(0.15)',
  },
  {
    id: 'polaroid',
    labelKey: 'filter.preset.polaroid',
    category: 'film',
    ops: [{ type: 'Polaroid' }],
    cssPreview: 'contrast(0.9) brightness(1.08) saturate(1.1) sepia(0.12)',
  },
  {
    id: 'brownie',
    labelKey: 'filter.preset.brownie',
    category: 'film',
    ops: [{ type: 'Brownie' }],
    cssPreview: 'sepia(0.55) contrast(1.05) brightness(0.95)',
  },
  {
    id: 'technicolor',
    labelKey: 'filter.preset.technicolor',
    category: 'film',
    ops: [{ type: 'Technicolor' }],
    cssPreview: 'saturate(1.5) contrast(1.2) hue-rotate(-8deg)',
  },
  {
    id: 'monoFilm',
    labelKey: 'filter.preset.monoFilm',
    category: 'film',
    ops: [
      { type: 'Grayscale' },
      { type: 'Contrast', value: 0.15 },
      { type: 'Noise', value: 0.12 },
    ],
    cssPreview: 'grayscale(1) contrast(1.18)',
  },
  {
    id: 'crossProcess',
    labelKey: 'filter.preset.crossProcess',
    category: 'film',
    ops: [
      { type: 'HueRotation', value: 0.18 },
      { type: 'Saturation', value: 0.3 },
      { type: 'Contrast', value: 0.2 },
      { type: 'Gamma', value: [1.15, 0.95, 1.2] },
    ],
    cssPreview: 'hue-rotate(28deg) saturate(1.4) contrast(1.2)',
  },
  {
    id: 'fadeFilm',
    labelKey: 'filter.preset.fadeFilm',
    category: 'film',
    ops: [
      { type: 'Sepia' },
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: -0.15 },
      { type: 'Saturation', value: -0.2 },
    ],
    cssPreview: 'sepia(0.35) brightness(1.08) contrast(0.85) saturate(0.75)',
  },

  // —— 文本（自常用迁入）——
  {
    id: 'originalText',
    labelKey: 'filter.preset.original',
    category: 'text',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'textInvert',
    labelKey: 'filter.preset.invert',
    category: 'text',
    ops: [{ type: 'Invert' }],
    cssPreview: 'invert(1)',
  },
  {
    id: 'textSoft',
    labelKey: 'filter.preset.textSoft',
    category: 'text',
    ops: [
      { type: 'Blur', value: 0.12 },
      { type: 'Brightness', value: 0.04 },
    ],
    cssPreview: 'blur(0.6px) brightness(1.04)',
  },
  {
    id: 'textBright',
    labelKey: 'filter.preset.textBright',
    category: 'text',
    ops: [{ type: 'Brightness', value: 0.22 }],
    cssPreview: 'brightness(1.28)',
  },
  {
    id: 'textBw',
    labelKey: 'filter.preset.textBw',
    category: 'text',
    ops: [
      { type: 'Grayscale' },
      { type: 'Contrast', value: 0.45 },
      { type: 'Brightness', value: 0.06 },
    ],
    cssPreview: 'grayscale(1) contrast(1.55) brightness(1.06)',
  },
  {
    id: 'textGray',
    labelKey: 'filter.preset.textGray',
    category: 'text',
    ops: [
      { type: 'Grayscale' },
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: 0.12 },
    ],
    cssPreview: 'grayscale(1) brightness(1.1) contrast(1.12)',
  },

  // —— 人像 ——
  {
    id: 'originalPortrait',
    labelKey: 'filter.preset.original',
    category: 'portrait',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'portraitBeauty',
    labelKey: 'filter.preset.portraitBeauty',
    category: 'portrait',
    ops: [
      { type: 'Brightness', value: 0.1 },
      { type: 'Contrast', value: -0.08 },
      { type: 'Saturation', value: 0.08 },
      { type: 'Blur', value: 0.1 },
    ],
    cssPreview: 'brightness(1.1) contrast(0.92) saturate(1.1) blur(0.45px)',
  },
  {
    id: 'portraitSkin',
    labelKey: 'filter.preset.portraitSkin',
    category: 'portrait',
    ops: [],
    cssPreview: 'sepia(0.12) saturate(1.08) brightness(1.04)',
    comingSoon: true,
  },
  {
    id: 'portraitColorize',
    labelKey: 'filter.preset.portraitColorize',
    category: 'portrait',
    ops: [],
    cssPreview: 'sepia(0.35) saturate(1.2) contrast(1.05)',
    comingSoon: true,
  },
  {
    id: 'portraitBright',
    labelKey: 'filter.preset.portraitBright',
    category: 'portrait',
    ops: [{ type: 'Brightness', value: 0.2 }],
    cssPreview: 'brightness(1.25)',
  },
  {
    id: 'softSkin',
    labelKey: 'filter.preset.softSkin',
    category: 'portrait',
    ops: [
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: -0.06 },
      { type: 'Saturation', value: 0.06 },
      { type: 'Blur', value: 0.05 },
    ],
    cssPreview: 'brightness(1.08) contrast(0.94) saturate(1.08) blur(0.3px)',
  },
  {
    id: 'warmPortrait',
    labelKey: 'filter.preset.warmPortrait',
    category: 'portrait',
    ops: [
      { type: 'HueRotation', value: -0.05 },
      { type: 'Brightness', value: 0.1 },
      { type: 'Vibrance', value: 0.12 },
      { type: 'Saturation', value: 0.1 },
    ],
    cssPreview: 'sepia(0.18) brightness(1.1) saturate(1.15)',
  },
  {
    id: 'coolPortrait',
    labelKey: 'filter.preset.coolPortrait',
    category: 'portrait',
    ops: [
      { type: 'HueRotation', value: 0.1 },
      { type: 'Brightness', value: 0.05 },
      { type: 'Saturation', value: -0.05 },
      { type: 'Contrast', value: 0.05 },
    ],
    cssPreview: 'hue-rotate(14deg) brightness(1.05) saturate(0.95)',
  },
  {
    id: 'glowPortrait',
    labelKey: 'filter.preset.glowPortrait',
    category: 'portrait',
    ops: [
      { type: 'Brightness', value: 0.12 },
      { type: 'Contrast', value: -0.12 },
      { type: 'Saturation', value: 0.15 },
    ],
    cssPreview: 'brightness(1.14) contrast(0.88) saturate(1.18)',
  },
  {
    id: 'mattePortrait',
    labelKey: 'filter.preset.mattePortrait',
    category: 'portrait',
    ops: [
      { type: 'Contrast', value: -0.2 },
      { type: 'Saturation', value: -0.15 },
      { type: 'Brightness', value: 0.06 },
    ],
    cssPreview: 'contrast(0.8) saturate(0.85) brightness(1.06)',
  },
  {
    id: 'dramaPortrait',
    labelKey: 'filter.preset.dramaPortrait',
    category: 'portrait',
    ops: [
      { type: 'Contrast', value: 0.28 },
      { type: 'Saturation', value: -0.1 },
      { type: 'Brightness', value: -0.04 },
    ],
    cssPreview: 'contrast(1.3) saturate(0.9) brightness(0.96)',
  },

  // —— 图纸（自常用迁入）——
  {
    id: 'originalDrawing',
    labelKey: 'filter.preset.original',
    category: 'drawing',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'drawingInvert',
    labelKey: 'filter.preset.invert',
    category: 'drawing',
    ops: [{ type: 'Invert' }],
    cssPreview: 'invert(1)',
  },
  {
    id: 'drawingLine',
    labelKey: 'filter.preset.drawingLine',
    category: 'drawing',
    ops: [
      { type: 'Convolute', matrix: SHARPEN_MATRIX },
      { type: 'Contrast', value: 0.12 },
    ],
    cssPreview: 'contrast(1.2) brightness(1.02)',
  },
  {
    id: 'drawingColor',
    labelKey: 'filter.preset.drawingColor',
    category: 'drawing',
    ops: [
      { type: 'Saturation', value: 0.28 },
      { type: 'Vibrance', value: 0.22 },
    ],
    cssPreview: 'saturate(1.4) contrast(1.05)',
  },
  {
    id: 'drawingMoire',
    labelKey: 'filter.preset.drawingMoire',
    category: 'drawing',
    ops: [],
    cssPreview: 'contrast(1.05) blur(0.35px)',
    comingSoon: true,
  },
  {
    id: 'drawingDenoise',
    labelKey: 'filter.preset.drawingDenoise',
    category: 'drawing',
    ops: [],
    cssPreview: 'contrast(0.95) brightness(1.02)',
    comingSoon: true,
  },

  // —— 风景 ——
  {
    id: 'originalLandscape',
    labelKey: 'filter.preset.original',
    category: 'landscape',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'vividLand',
    labelKey: 'filter.preset.vividLand',
    category: 'landscape',
    ops: [
      { type: 'Saturation', value: 0.4 },
      { type: 'Vibrance', value: 0.3 },
      { type: 'Contrast', value: 0.15 },
    ],
    cssPreview: 'saturate(1.5) contrast(1.15)',
  },
  {
    id: 'misty',
    labelKey: 'filter.preset.misty',
    category: 'landscape',
    ops: [
      { type: 'Brightness', value: 0.1 },
      { type: 'Contrast', value: -0.22 },
      { type: 'Saturation', value: -0.18 },
      { type: 'Blur', value: 0.04 },
    ],
    cssPreview: 'brightness(1.1) contrast(0.78) saturate(0.8) blur(0.35px)',
  },
  {
    id: 'sunset',
    labelKey: 'filter.preset.sunset',
    category: 'landscape',
    ops: [
      { type: 'HueRotation', value: -0.1 },
      { type: 'Saturation', value: 0.25 },
      { type: 'Brightness', value: 0.05 },
      { type: 'Contrast', value: 0.1 },
      { type: 'Gamma', value: [1.15, 1.0, 0.9] },
    ],
    cssPreview: 'sepia(0.3) saturate(1.35) contrast(1.1) hue-rotate(-12deg)',
  },
  {
    id: 'forest',
    labelKey: 'filter.preset.forest',
    category: 'landscape',
    ops: [
      { type: 'HueRotation', value: 0.08 },
      { type: 'Saturation', value: 0.2 },
      { type: 'Contrast', value: 0.12 },
      { type: 'Gamma', value: [0.95, 1.1, 0.95] },
    ],
    cssPreview: 'hue-rotate(12deg) saturate(1.3) contrast(1.12)',
  },
  {
    id: 'ocean',
    labelKey: 'filter.preset.ocean',
    category: 'landscape',
    ops: [
      { type: 'HueRotation', value: 0.15 },
      { type: 'Saturation', value: 0.18 },
      { type: 'Brightness', value: 0.04 },
      { type: 'Contrast', value: 0.08 },
    ],
    cssPreview: 'hue-rotate(22deg) saturate(1.25) brightness(1.04)',
  },
  {
    id: 'goldenHour',
    labelKey: 'filter.preset.goldenHour',
    category: 'landscape',
    ops: [
      { type: 'HueRotation', value: -0.08 },
      { type: 'Brightness', value: 0.08 },
      { type: 'Saturation', value: 0.2 },
      { type: 'Vibrance', value: 0.18 },
    ],
    cssPreview: 'sepia(0.25) brightness(1.08) saturate(1.3)',
  },
  {
    id: 'winter',
    labelKey: 'filter.preset.winter',
    category: 'landscape',
    ops: [
      { type: 'HueRotation', value: 0.12 },
      { type: 'Brightness', value: 0.1 },
      { type: 'Saturation', value: -0.25 },
      { type: 'Contrast', value: 0.08 },
    ],
    cssPreview: 'hue-rotate(16deg) brightness(1.1) saturate(0.7) contrast(1.08)',
  },
  {
    id: 'desert',
    labelKey: 'filter.preset.desert',
    category: 'landscape',
    ops: [
      { type: 'Sepia' },
      { type: 'Saturation', value: 0.15 },
      { type: 'Contrast', value: 0.1 },
      { type: 'Brightness', value: 0.05 },
    ],
    cssPreview: 'sepia(0.4) saturate(1.2) contrast(1.1) brightness(1.05)',
  },

  // —— 美食 ——
  {
    id: 'originalFood',
    labelKey: 'filter.preset.original',
    category: 'food',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'foodVivid',
    labelKey: 'filter.preset.foodVivid',
    category: 'food',
    ops: [
      { type: 'Saturation', value: 0.42 },
      { type: 'Vibrance', value: 0.28 },
      { type: 'Contrast', value: 0.12 },
      { type: 'Brightness', value: 0.04 },
    ],
    cssPreview: 'saturate(1.55) contrast(1.12) brightness(1.04)',
  },
  {
    id: 'creamy',
    labelKey: 'filter.preset.creamy',
    category: 'food',
    ops: [
      { type: 'Brightness', value: 0.12 },
      { type: 'Contrast', value: -0.12 },
      { type: 'Saturation', value: 0.08 },
      { type: 'HueRotation', value: -0.04 },
      { type: 'Gamma', value: [1.12, 1.08, 1.02] },
    ],
    cssPreview: 'brightness(1.14) contrast(0.88) saturate(1.1) sepia(0.12)',
  },
  {
    id: 'delicious',
    labelKey: 'filter.preset.delicious',
    category: 'food',
    ops: [
      { type: 'HueRotation', value: -0.08 },
      { type: 'Saturation', value: 0.3 },
      { type: 'Contrast', value: 0.14 },
      { type: 'Vibrance', value: 0.2 },
      { type: 'Brightness', value: 0.06 },
    ],
    cssPreview: 'sepia(0.22) saturate(1.4) contrast(1.14) brightness(1.06)',
  },
  {
    id: 'picnic',
    labelKey: 'filter.preset.picnic',
    category: 'food',
    ops: [
      { type: 'Brightness', value: 0.1 },
      { type: 'Saturation', value: 0.22 },
      { type: 'Contrast', value: 0.06 },
      { type: 'HueRotation', value: 0.04 },
      { type: 'Vibrance', value: 0.15 },
    ],
    cssPreview: 'brightness(1.1) saturate(1.3) contrast(1.06) hue-rotate(6deg)',
  },
  {
    id: 'caramel',
    labelKey: 'filter.preset.caramel',
    category: 'food',
    ops: [
      { type: 'Sepia' },
      { type: 'Saturation', value: 0.18 },
      { type: 'Brightness', value: 0.04 },
      { type: 'Contrast', value: 0.08 },
      { type: 'Gamma', value: [1.15, 1.05, 0.92] },
    ],
    cssPreview: 'sepia(0.4) saturate(1.25) contrast(1.08) brightness(1.04)',
  },
  {
    id: 'freshFood',
    labelKey: 'filter.preset.freshFood',
    category: 'food',
    ops: [
      { type: 'HueRotation', value: 0.08 },
      { type: 'Saturation', value: 0.25 },
      { type: 'Brightness', value: 0.08 },
      { type: 'Contrast', value: 0.05 },
      { type: 'Vibrance', value: 0.18 },
    ],
    cssPreview: 'hue-rotate(12deg) saturate(1.35) brightness(1.08) contrast(1.05)',
  },
  {
    id: 'roast',
    labelKey: 'filter.preset.roast',
    category: 'food',
    ops: [
      { type: 'HueRotation', value: -0.1 },
      { type: 'Contrast', value: 0.2 },
      { type: 'Saturation', value: 0.15 },
      { type: 'Brightness', value: -0.02 },
      { type: 'Gamma', value: [1.18, 1.0, 0.88] },
    ],
    cssPreview: 'sepia(0.28) contrast(1.2) saturate(1.2) brightness(0.98) hue-rotate(-10deg)',
  },
  {
    id: 'dessert',
    labelKey: 'filter.preset.dessert',
    category: 'food',
    ops: [
      { type: 'Brightness', value: 0.14 },
      { type: 'Contrast', value: -0.08 },
      { type: 'Saturation', value: 0.18 },
      { type: 'HueRotation', value: -0.06 },
      { type: 'Blur', value: 0.03 },
    ],
    cssPreview: 'brightness(1.16) contrast(0.92) saturate(1.22) sepia(0.15)',
  },

  // —— 创意 ——
  {
    id: 'originalCreative',
    labelKey: 'filter.preset.original',
    category: 'creative',
    ops: [],
    cssPreview: 'none',
  },
  {
    id: 'clay',
    labelKey: 'filter.preset.clay',
    category: 'creative',
    ops: [
      { type: 'Contrast', value: 0.2 },
      { type: 'Saturation', value: 0.35 },
      { type: 'Brightness', value: 0.06 },
      { type: 'Blur', value: 0.06 },
    ],
    cssPreview: 'contrast(1.2) saturate(1.4) brightness(1.06) blur(0.35px)',
  },
  {
    id: 'watercolor',
    labelKey: 'filter.preset.watercolor',
    category: 'creative',
    ops: [
      { type: 'Saturation', value: 0.2 },
      { type: 'Contrast', value: -0.08 },
      { type: 'Blur', value: 0.12 },
      { type: 'Noise', value: 0.08 },
    ],
    cssPreview: 'saturate(1.25) contrast(0.92) blur(0.6px)',
  },
  {
    id: 'cartoon',
    labelKey: 'filter.preset.cartoon',
    category: 'creative',
    ops: [
      { type: 'Contrast', value: 0.35 },
      { type: 'Saturation', value: 0.45 },
      { type: 'Brightness', value: 0.05 },
    ],
    cssPreview: 'contrast(1.4) saturate(1.55) brightness(1.05)',
  },
  {
    id: 'flatIllust',
    labelKey: 'filter.preset.flatIllust',
    category: 'creative',
    ops: [
      { type: 'Contrast', value: 0.25 },
      { type: 'Saturation', value: 0.3 },
      { type: 'Pixelate', value: 0.12 },
    ],
    cssPreview: 'contrast(1.25) saturate(1.35)',
  },
  {
    id: 'sketch',
    labelKey: 'filter.preset.sketch',
    category: 'creative',
    ops: [
      { type: 'Grayscale' },
      { type: 'Contrast', value: 0.4 },
      {
        type: 'Convolute',
        matrix: [-1, -1, -1, -1, 8, -1, -1, -1, -1],
      },
    ],
    cssPreview: 'grayscale(1) contrast(1.6) invert(0.05)',
  },
  {
    id: 'oilPaint',
    labelKey: 'filter.preset.oilPaint',
    category: 'creative',
    ops: [
      { type: 'Saturation', value: 0.4 },
      { type: 'Contrast', value: 0.2 },
      { type: 'Blur', value: 0.1 },
      { type: 'Vibrance', value: 0.2 },
    ],
    cssPreview: 'saturate(1.5) contrast(1.2) blur(0.5px)',
  },
  {
    id: 'inkWash',
    labelKey: 'filter.preset.inkWash',
    category: 'creative',
    ops: [
      { type: 'Grayscale' },
      { type: 'Contrast', value: 0.25 },
      { type: 'Brightness', value: 0.05 },
      { type: 'Blur', value: 0.04 },
    ],
    cssPreview: 'grayscale(1) contrast(1.25) brightness(1.05)',
  },
  {
    id: 'cyberpunk',
    labelKey: 'filter.preset.cyberpunk',
    category: 'creative',
    ops: [
      { type: 'HueRotation', value: 0.35 },
      { type: 'Saturation', value: 0.5 },
      { type: 'Contrast', value: 0.25 },
      { type: 'Brightness', value: -0.05 },
      { type: 'Gamma', value: [1.2, 0.9, 1.35] },
    ],
    cssPreview: 'hue-rotate(55deg) saturate(1.7) contrast(1.25) brightness(0.95)',
  },
  {
    id: 'pastel',
    labelKey: 'filter.preset.pastel',
    category: 'creative',
    ops: [
      { type: 'Brightness', value: 0.12 },
      { type: 'Contrast', value: -0.15 },
      { type: 'Saturation', value: 0.15 },
      { type: 'HueRotation', value: -0.04 },
    ],
    cssPreview: 'brightness(1.14) contrast(0.85) saturate(1.2) sepia(0.1)',
  },
  {
    id: 'starry',
    labelKey: 'filter.preset.starry',
    category: 'creative',
    ops: [
      { type: 'HueRotation', value: 0.25 },
      { type: 'Contrast', value: 0.3 },
      { type: 'Saturation', value: 0.35 },
      { type: 'Brightness', value: -0.08 },
      { type: 'Noise', value: 0.15 },
    ],
    cssPreview: 'hue-rotate(40deg) contrast(1.3) saturate(1.45) brightness(0.92)',
  },
  {
    id: 'pixelArt',
    labelKey: 'filter.preset.pixelArt',
    category: 'creative',
    ops: [
      { type: 'Pixelate', value: 0.45 },
      { type: 'Contrast', value: 0.15 },
      { type: 'Saturation', value: 0.2 },
    ],
    cssPreview: 'contrast(1.15) saturate(1.25)',
  },
]

export function presetsByCategory(category: FilterCategory) {
  return FILTER_PRESETS.filter((p) => p.category === category)
}

export function getFilterPreset(id: string): FilterPreset | undefined {
  return FILTER_PRESETS.find((p) => p.id === id)
}

/** Category "原图" tiles — clear filters; empty ops and not comingSoon. */
export function isOriginalFilterPreset(preset: FilterPreset | undefined): boolean {
  return Boolean(preset && !preset.comingSoon && preset.ops.length === 0)
}

/** 常用 panel filter shortcuts (文本强化 / 人像美颜). */
export function commonFilterShortcuts(): FilterPreset[] {
  return COMMON_FILTER_SHORTCUT_IDS.map((id) => getFilterPreset(id)).filter(
    (p): p is FilterPreset => Boolean(p),
  )
}

/** Presets with real ops can expose intensity in the detail section. */
export function presetSupportsDetails(preset: FilterPreset | undefined): boolean {
  return Boolean(preset && !preset.comingSoon && preset.ops.length > 0)
}

const IDENTITY_COLOR_MATRIX = [
  1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0,
]

const GRAYSCALE_MATRIX = [
  0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152,
  0.0722, 0, 0, 0, 0, 0, 1, 0,
]

const SEPIA_MATRIX = [
  0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0,
  0, 0, 0, 0, 1, 0,
]

const INVERT_MATRIX = [
  -1, 0, 0, 0, 1, 0, -1, 0, 0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0,
]

const IDENTITY_CONVOLUTE = [0, 0, 0, 0, 1, 0, 0, 0, 0]

function lerpNumber(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function lerpMatrix(from: number[], to: number[], t: number) {
  const len = Math.min(from.length, to.length)
  const out = new Array<number>(len)
  for (let i = 0; i < len; i += 1) {
    out[i] = lerpNumber(from[i]!, to[i]!, t)
  }
  return out
}

/**
 * Scale a preset toward identity by intensity `t` in [0, 1].
 * Parametric ops lerp; grayscale/sepia/invert use ColorMatrix blends;
 * complex named film looks stay full-strength whenever t > 0.
 */
export function scaleFilterOps(ops: FilterOp[], t: number): FilterOp[] {
  const k = Math.max(0, Math.min(1, t))
  if (k <= 0) return []
  if (k >= 1) return ops.map((op) => ({ ...op }))

  const out: FilterOp[] = []
  for (const op of ops) {
    switch (op.type) {
      case 'Brightness':
      case 'Contrast':
      case 'Saturation':
      case 'Vibrance':
      case 'HueRotation':
      case 'Blur':
      case 'Noise':
      case 'Pixelate':
        out.push({ type: op.type, value: op.value * k })
        break
      case 'Gamma':
        out.push({
          type: 'Gamma',
          value: [
            lerpNumber(1, op.value[0], k),
            lerpNumber(1, op.value[1], k),
            lerpNumber(1, op.value[2], k),
          ],
        })
        break
      case 'ColorMatrix':
        out.push({
          type: 'ColorMatrix',
          matrix: lerpMatrix(IDENTITY_COLOR_MATRIX, op.matrix, k),
        })
        break
      case 'Convolute':
        out.push({
          type: 'Convolute',
          matrix: lerpMatrix(IDENTITY_CONVOLUTE, op.matrix, k),
        })
        break
      case 'Grayscale':
      case 'BlackWhite':
        out.push({
          type: 'ColorMatrix',
          matrix: lerpMatrix(IDENTITY_COLOR_MATRIX, GRAYSCALE_MATRIX, k),
        })
        break
      case 'Sepia':
        out.push({
          type: 'ColorMatrix',
          matrix: lerpMatrix(IDENTITY_COLOR_MATRIX, SEPIA_MATRIX, k),
        })
        break
      case 'Invert':
        out.push({
          type: 'ColorMatrix',
          matrix: lerpMatrix(IDENTITY_COLOR_MATRIX, INVERT_MATRIX, k),
        })
        break
      case 'Vintage':
      case 'Kodachrome':
      case 'Polaroid':
      case 'Brownie':
      case 'Technicolor':
        out.push({ ...op })
        break
      default:
        break
    }
  }
  return out
}
