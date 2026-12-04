import type { Component } from 'vue'
import {
  AdjustmentIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleIcon,
  CloseIcon,
  ColorInvertIcon,
  CombinationIcon,
  FilterIcon,
  FormatVerticalAlignCenterIcon,
  FormatVerticalAlignLeftIcon,
  FormatVerticalAlignRightIcon,
  HeartIcon,
  LocationIcon,
  PenIcon,
  RectangleIcon,
  RotateIcon,
  RulerIcon,
  SizeChangeIcon,
  SlashIcon,
  StarIcon,
  TextIcon,
  TextformatBoldIcon,
  TextformatItalicIcon,
  TextformatUnderlineIcon,
} from 'tdesign-icons-vue-next'
import {
  Crop,
  Ellipse,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  Spline,
  Squircle,
  Triangle,
} from '@lucide/vue'

export type ToolIconSource = 'tdesign' | 'lucide'

export type ToolIconDef = {
  component: Component
  source: ToolIconSource
}

/** Prefer TDesign icons; use Lucide only when TDesign has no close match. */
export const toolIcons = {
  adjust: { component: AdjustmentIcon, source: 'tdesign' },
  crop: { component: Crop, source: 'lucide' },
  flip: { component: FlipHorizontal2, source: 'lucide' },
  rotate: { component: RotateIcon, source: 'tdesign' },
  straighten: { component: RulerIcon, source: 'tdesign' },
  resize: { component: SizeChangeIcon, source: 'tdesign' },
  draw: { component: PenIcon, source: 'tdesign' },
  shape: { component: CombinationIcon, source: 'tdesign' },
  icon: { component: StarIcon, source: 'tdesign' },
  text: { component: TextIcon, source: 'tdesign' },
  mask: { component: ColorInvertIcon, source: 'tdesign' },
  filter: { component: FilterIcon, source: 'tdesign' },
  flipX: { component: FlipHorizontal2, source: 'lucide' },
  flipY: { component: FlipVertical2, source: 'lucide' },
  rotateLeft: { component: RotateCcw, source: 'lucide' },
  rotateRight: { component: RotateCw, source: 'lucide' },
  freeDraw: { component: Spline, source: 'lucide' },
  line: { component: SlashIcon, source: 'tdesign' },
  rect: { component: RectangleIcon, source: 'tdesign' },
  roundRect: { component: Squircle, source: 'lucide' },
  circle: { component: CircleIcon, source: 'tdesign' },
  ellipse: { component: Ellipse, source: 'lucide' },
  triangle: { component: Triangle, source: 'lucide' },
  apply: { component: CheckIcon, source: 'tdesign' },
  cancel: { component: CloseIcon, source: 'tdesign' },
  bold: { component: TextformatBoldIcon, source: 'tdesign' },
  italic: { component: TextformatItalicIcon, source: 'tdesign' },
  underline: { component: TextformatUnderlineIcon, source: 'tdesign' },
  alignLeft: { component: FormatVerticalAlignLeftIcon, source: 'tdesign' },
  alignCenter: { component: FormatVerticalAlignCenterIcon, source: 'tdesign' },
  alignRight: { component: FormatVerticalAlignRightIcon, source: 'tdesign' },
  heart: { component: HeartIcon, source: 'tdesign' },
  star: { component: StarIcon, source: 'tdesign' },
  location: { component: LocationIcon, source: 'tdesign' },
  arrow: { component: ArrowRightIcon, source: 'tdesign' },
} as const satisfies Record<string, ToolIconDef>

export type ToolSvgName = keyof typeof toolIcons
