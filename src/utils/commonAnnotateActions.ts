/** 常用 → 添加：一键创建，不进入细节工具栏。 */

import type { ToolSvgName } from '@/components/editor/icons/ToolIcons'
import type { AnnotateLayout } from '@/types'
import type { MessageKey } from '@/i18n/messages'

export type CommonAnnotateAction = {
  id: string
  layout: Extract<AnnotateLayout, 'text' | 'line' | 'rect' | 'circle'>
  labelKey: MessageKey
  icon: ToolSvgName
}

export const COMMON_ANNOTATE_ACTIONS: CommonAnnotateAction[] = [
  {
    id: 'text',
    layout: 'text',
    labelKey: 'annotate.layout.text',
    icon: 'text',
  },
  {
    id: 'line',
    layout: 'line',
    labelKey: 'annotate.layout.line',
    icon: 'line',
  },
  {
    id: 'rect',
    layout: 'rect',
    labelKey: 'annotate.layout.rect',
    icon: 'rect',
  },
  {
    id: 'circle',
    layout: 'circle',
    labelKey: 'annotate.layout.circle',
    icon: 'circle',
  },
]

export function isCommonAnnotateLayout(
  layout: AnnotateLayout,
): layout is CommonAnnotateAction['layout'] {
  return (
    layout === 'text' ||
    layout === 'line' ||
    layout === 'rect' ||
    layout === 'circle'
  )
}
