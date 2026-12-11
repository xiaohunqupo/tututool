import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cellsPerOutputPage,
  chunkPages,
  layoutCellRects,
  layoutCells,
  pageSizePt,
} from './pdfLayouts.ts'

describe('pdfLayouts', () => {
  it('counts cells in a layout', () => {
    assert.equal(layoutCells('1x1'), 1)
    assert.equal(layoutCells('2x2'), 4)
    assert.equal(layoutCells('3x2'), 6)
  })

  it('chunks pages by cell count', () => {
    assert.deepEqual(chunkPages([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  })

  it('swaps paper edges for landscape', () => {
    const portrait = pageSizePt('A4', 'portrait')
    const landscape = pageSizePt('A4', 'landscape')
    assert.equal(portrait.width, landscape.height)
    assert.equal(portrait.height, landscape.width)
  })

  it('forces one cell per page for per-page export', () => {
    assert.equal(
      cellsPerOutputPage({ stitchMode: 'template', layoutId: '2x2', exportMode: 'perPage' }),
      1,
    )
    assert.equal(
      cellsPerOutputPage({ stitchMode: 'template', layoutId: '2x2', exportMode: 'merge' }),
      4,
    )
  })

  it('lays out template cells inside the content box', () => {
    const cells = layoutCellRects(200, 200, '2x2', 36)
    assert.equal(cells.length, 4)
    assert.equal(cells[0].left, 0)
    assert.equal(cells[0].top, 0)
    assert.ok(cells[1].left > cells[0].left)
    assert.ok(cells[2].top > cells[0].top)
  })
})
