/** 常用 panel helpers — filter shortcuts live in filterPresets. */

import {
  commonFilterShortcuts,
  getFilterPreset,
  presetSupportsDetails,
  type FilterPreset,
} from '@/utils/filterPresets'

export type CommonPreset = FilterPreset

export function getCommonPreset(id: string): CommonPreset | undefined {
  return getFilterPreset(id)
}

export function commonSupportsDetails(preset: CommonPreset | undefined): boolean {
  return presetSupportsDetails(preset)
}

export { commonFilterShortcuts }
