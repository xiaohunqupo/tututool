import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cloneComposeSheetEdit,
  emptyComposeSheetEdit,
  isComposeSheetEditEmpty,
  preserveComposeFiltersIfNoSource,
  remapPageEditMapAfterInsert,
  remapPageEditMapAfterRemove,
  resolveComposeEditForPage,
} from './composeEditStack.ts'

const overlay = { type: 'rect', left: 10 }
const filter = { type: 'Brightness', brightness: 0.2 }

describe('composeEditStack', () => {
  it('clones overlays and filters without sharing arrays', () => {
    const src = { overlays: [overlay], filters: [filter] }
    const copy = cloneComposeSheetEdit(src)
    copy.overlays[0]!.left = 99
    assert.equal(src.overlays[0]!.left, 10)
  })

  it('resolves all-scope to the shared snapshot', () => {
    const allEdit = { overlays: [overlay], filters: [filter] }
    const resolved = resolveComposeEditForPage({
      scope: 'all',
      pageIndex: 2,
      allEdit,
      pageEdits: { '2': emptyComposeSheetEdit() },
    })
    assert.equal(resolved.overlays.length, 1)
    assert.equal(resolved.filters.length, 1)
  })

  it('resolves page-scope to the page snapshot when present', () => {
    const resolved = resolveComposeEditForPage({
      scope: 'page',
      pageIndex: 1,
      allEdit: { overlays: [overlay], filters: [] },
      pageEdits: { '1': { overlays: [], filters: [filter] } },
    })
    assert.equal(resolved.overlays.length, 0)
    assert.equal(resolved.filters.length, 1)
  })

  it('falls back to the shared snapshot for untouched pages', () => {
    const resolved = resolveComposeEditForPage({
      scope: 'page',
      pageIndex: 3,
      allEdit: { overlays: [overlay], filters: [filter] },
      pageEdits: {},
    })
    assert.equal(isComposeSheetEditEmpty(resolved), false)
    assert.equal(resolved.overlays.length, 1)
  })

  it('shifts page snapshots when a free sheet is inserted', () => {
    const next = remapPageEditMapAfterInsert(
      {
        '0': { overlays: [overlay], filters: [] },
        '1': { overlays: [], filters: [filter] },
      },
      1,
    )
    assert.equal(next['0']?.overlays.length, 1)
    assert.equal(next['1'], undefined)
    assert.equal(next['2']?.filters.length, 1)
  })

  it('drops and shifts page snapshots when a free sheet is removed', () => {
    const next = remapPageEditMapAfterRemove(
      {
        '0': { overlays: [overlay], filters: [] },
        '1': { overlays: [], filters: [filter] },
        '2': { overlays: [{ type: 'circle' }], filters: [] },
      },
      1,
    )
    assert.equal(next['0']?.overlays.length, 1)
    assert.equal(next['1']?.overlays[0]?.type, 'circle')
    assert.equal(next['2'], undefined)
  })

  it('keeps previous filters when the live sheet has no source image', () => {
    const kept = preserveComposeFiltersIfNoSource(
      { overlays: [overlay], filters: [] },
      { overlays: [], filters: [filter] },
      false,
    )
    assert.equal(kept.overlays.length, 1)
    assert.equal(kept.filters.length, 1)
    const live = preserveComposeFiltersIfNoSource(
      { overlays: [], filters: [] },
      { overlays: [], filters: [filter] },
      true,
    )
    assert.equal(live.filters.length, 0)
  })
})
