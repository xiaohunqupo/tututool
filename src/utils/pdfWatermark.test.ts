import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PDF_WATERMARK } from '@/utils/pdfLayouts'
import { paintPdfWatermark, renderPdfWatermarkDataUrl } from '@/utils/pdfWatermark'

describe('pdfWatermark', () => {
  it('skips none / empty text', () => {
    const fillRect = vi.fn()
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 40 })),
      beginPath: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      strokeRect: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fillRect,
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D

    paintPdfWatermark(ctx, 200, 200, { ...DEFAULT_PDF_WATERMARK, style: 'none' })
    expect(ctx.fillText).not.toHaveBeenCalled()

    paintPdfWatermark(ctx, 200, 200, {
      ...DEFAULT_PDF_WATERMARK,
      style: 'text',
      text: '   ',
    })
    expect(ctx.fillText).not.toHaveBeenCalled()
  })

  it('paints a single text mark when enabled', () => {
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn(() => ({ width: 40 })),
      beginPath: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      strokeRect: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D

    paintPdfWatermark(ctx, 200, 300, {
      ...DEFAULT_PDF_WATERMARK,
      style: 'text',
      text: '严禁复制',
      pattern: 'single',
    })
    expect(ctx.fillText).toHaveBeenCalled()
    expect(renderPdfWatermarkDataUrl).toBeTypeOf('function')
  })
})
