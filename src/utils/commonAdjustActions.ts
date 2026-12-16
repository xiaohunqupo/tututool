/** Simple one-tap adjust actions for the 常用 panel (no crop / mode UI). */

import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MessageKey } from '@/i18n/messages'

export type CommonAdjustAction =
  | {
      id: string
      kind: 'ratio'
      ratioW: number
      ratioH: number
      labelKey: MessageKey
      hintKey: MessageKey
      icon: ToolSvgName
    }
  | {
      id: string
      kind: 'size'
      width: number
      height: number
      labelKey: MessageKey
      hintKey: MessageKey
      icon: ToolSvgName
    }
  | {
      id: string
      kind: 'rotate'
      deg: number
      labelKey: MessageKey
      hintKey: MessageKey
      icon: ToolSvgName
    }
  | {
      id: string
      kind: 'flip'
      axis: 'x' | 'y'
      labelKey: MessageKey
      hintKey: MessageKey
      icon: ToolSvgName
    }

export const COMMON_ADJUST_ACTIONS: CommonAdjustAction[] = [
  {
    id: 'ratio-1-1',
    kind: 'ratio',
    ratioW: 1,
    ratioH: 1,
    labelKey: 'common.adjust.ratio11',
    hintKey: 'common.adjust.ratio11.hint',
    icon: 'crop',
  },
  {
    id: 'ratio-16-9',
    kind: 'ratio',
    ratioW: 16,
    ratioH: 9,
    labelKey: 'common.adjust.ratio169',
    hintKey: 'common.adjust.ratio169.hint',
    icon: 'crop',
  },
  {
    id: 'size-512',
    kind: 'size',
    width: 512,
    height: 512,
    labelKey: 'common.adjust.size512',
    hintKey: 'common.adjust.size512.hint',
    icon: 'resize',
  },
  {
    id: 'size-1024-768',
    kind: 'size',
    width: 1024,
    height: 768,
    labelKey: 'common.adjust.size1024x768',
    hintKey: 'common.adjust.size1024x768.hint',
    icon: 'resize',
  },
  {
    id: 'rotate-left',
    kind: 'rotate',
    deg: -90,
    labelKey: 'common.adjust.rotateLeft',
    hintKey: 'common.adjust.rotateLeft.hint',
    icon: 'rotateLeft',
  },
  {
    id: 'rotate-right',
    kind: 'rotate',
    deg: 90,
    labelKey: 'common.adjust.rotateRight',
    hintKey: 'common.adjust.rotateRight.hint',
    icon: 'rotateRight',
  },
  {
    id: 'flip-x',
    kind: 'flip',
    axis: 'x',
    labelKey: 'common.adjust.flipX',
    hintKey: 'common.adjust.flipX.hint',
    icon: 'flipX',
  },
  {
    id: 'flip-y',
    kind: 'flip',
    axis: 'y',
    labelKey: 'common.adjust.flipY',
    hintKey: 'common.adjust.flipY.hint',
    icon: 'flipY',
  },
]

/** Stretch current size onto the given aspect (no crop). */
export function sizeForRatio(
  width: number,
  height: number,
  ratioW: number,
  ratioH: number,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const target = ratioW / Math.max(1e-6, ratioH)
  const current = w / Math.max(1, h)
  if (Math.abs(current - target) < 1e-6) return { width: w, height: h }
  // Keep the longer side, stretch the other to hit the ratio.
  if (w >= h) {
    return { width: w, height: Math.max(1, Math.round(w * (ratioH / ratioW))) }
  }
  return { width: Math.max(1, Math.round(h * (ratioW / ratioH))), height: h }
}
