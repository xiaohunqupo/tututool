import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { wipeRectsFromWords } from './ocrInpaint.ts'
import type { OcrWord } from './ocrTable.ts'

describe('wipeRectsFromWords', () => {
  it('pads word boxes and skips empty text', () => {
    const words: OcrWord[] = [
      { text: 'Hi', confidence: 90, x0: 10, y0: 20, x1: 40, y1: 36 },
      { text: '   ', confidence: 90, x0: 0, y0: 0, x1: 5, y1: 5 },
    ]
    const rects = wipeRectsFromWords(words, 2)
    assert.equal(rects.length, 1)
    assert.deepEqual(rects[0], { x0: 8, y0: 18, x1: 42, y1: 38 })
  })
})
