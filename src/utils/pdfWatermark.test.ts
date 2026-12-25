import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_PDF_WATERMARK } from './pdfLayouts.ts'
import { paintPdfWatermark, renderPdfWatermarkDataUrl } from './pdfWatermark.ts'

function mockCtx() {
  const fillTextCalls: unknown[][] = []
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    fillText(...args: unknown[]) {
      fillTextCalls.push(args)
    },
    measureText() {
      return { width: 40 }
    },
    beginPath() {},
    arc() {},
    stroke() {},
    fill() {},
    strokeRect() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillRect() {},
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    textAlign: 'center',
    textBaseline: 'middle',
    fillTextCalls,
  }
  return ctx as unknown as CanvasRenderingContext2D & { fillTextCalls: unknown[][] }
}

describe('pdfWatermark', () => {
  it('skips none / empty text', () => {
    const ctx = mockCtx()
    paintPdfWatermark(ctx, 200, 200, { ...DEFAULT_PDF_WATERMARK, style: 'none' })
    assert.equal(ctx.fillTextCalls.length, 0)

    paintPdfWatermark(ctx, 200, 200, {
      ...DEFAULT_PDF_WATERMARK,
      style: 'text',
      text: '   ',
    })
    assert.equal(ctx.fillTextCalls.length, 0)
  })

  it('paints a single text mark when enabled', () => {
    const ctx = mockCtx()
    paintPdfWatermark(ctx, 200, 300, {
      ...DEFAULT_PDF_WATERMARK,
      style: 'text',
      text: '严禁复制',
      pattern: 'single',
    })
    assert.ok(ctx.fillTextCalls.length > 0)
    assert.equal(typeof renderPdfWatermarkDataUrl, 'function')
  })
})
