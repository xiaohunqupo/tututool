/** 抠图 actions shared by the matting tool and 常用 panel. */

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
    id: 'remove-ai-watermark',
    action: 'removeAiWatermark',
    labelKey: 'matting.removeAiWatermark',
    icon: 'mattingAiWatermark',
  },
]

/** 常用 panel：不含「移除 AI 水印」，完整能力见抠图工具。 */
export const COMMON_MATTING_ACTIONS: MattingActionDef[] = MATTING_ACTIONS.filter(
  (item) => item.action !== 'removeAiWatermark',
)
