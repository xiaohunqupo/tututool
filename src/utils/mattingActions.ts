/** 移除 tool actions shared by the matting panel and 常用 panel. */

import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { MattingAction } from '@/utils/imageMatting'
import type { MessageKey } from '@/i18n/messages'

export type MattingActionDef = {
  id: string
  action: MattingAction
  labelKey: MessageKey
  icon: ToolSvgName
}

export const MATTING_ACTIONS: MattingActionDef[] = [
  {
    id: 'remove-bg',
    action: 'removeBg',
    labelKey: 'matting.removeBg',
    icon: 'mattingRemoveBg',
  },
  {
    id: 'remove-watermark',
    action: 'removeWatermark',
    labelKey: 'matting.removeWatermark',
    icon: 'mattingWatermark',
  },
  {
    id: 'remove-digital-watermark',
    action: 'removeDigitalWatermark',
    labelKey: 'matting.removeDigitalWatermark',
    icon: 'mattingDigitalWatermark',
  },
]

/** 常用 panel shortcuts — same set as the full 移除 tool for now. */
export const COMMON_MATTING_ACTIONS: MattingActionDef[] = MATTING_ACTIONS
