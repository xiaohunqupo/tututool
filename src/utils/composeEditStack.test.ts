import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cloneComposeSheetEdit,
  emptyComposeSheetEdit,
  isComposeSheetEditEmpty,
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
})
