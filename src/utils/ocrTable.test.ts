import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tableToLines, wordsToTable, type OcrWord } from './ocrTable.ts'

function word(text: string, x0: number, y0: number, x1: number, y1: number, confidence = 90): OcrWord {
  return { text, x0, y0, x1, y1, confidence }
}

describe('wordsToTable', () => {
  it('splits a table into aligned columns', () => {
    const rows = wordsToTable([
      word('姓名', 10, 10, 40, 30),
      word('张三', 120, 12, 160, 30),
      word('年龄', 10, 50, 40, 70),
      word('18', 120, 50, 140, 70),
    ])
    assert.deepEqual(rows, [
      ['姓名', '张三'],
      ['年龄', '18'],
    ])
  })

  it('keeps a sentence in one cell', () => {
    const rows = wordsToTable([
      word('你好', 10, 10, 40, 30),
      word('世界', 48, 10, 80, 30),
    ])
    assert.deepEqual(rows, [['你好 世界']])
  })

  it('drops low-confidence words', () => {
    assert.deepEqual(wordsToTable([word('噪声', 10, 10, 40, 30, 10)]), [])
  })

  it('joins cells into lines', () => {
    assert.deepEqual(tableToLines([['姓名', '张三'], ['备注']]), ['姓名\t张三', '备注'])
  })
})
