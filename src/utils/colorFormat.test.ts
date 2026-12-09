import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeColor } from './colorFormat.ts'

describe('normalizeColor', () => {
  it('keeps empty', () => {
    assert.equal(normalizeColor(''), '')
    assert.equal(normalizeColor('   '), '')
  })

  it('normalizes hex forms to #rrggbb / #rrggbbaa', () => {
    assert.equal(normalizeColor('#E34D59'), '#e34d59')
    assert.equal(normalizeColor('#abc'), '#aabbcc')
    assert.equal(normalizeColor('#e34d59ff'), '#e34d59')
    assert.equal(normalizeColor('#e34d5980'), '#e34d5980')
  })

  it('normalizes rgb/rgba to hex', () => {
    assert.equal(normalizeColor('rgb(227, 77, 89)'), '#e34d59')
    assert.equal(normalizeColor('rgba(176, 30, 30, 1)'), '#b01e1e')
    assert.equal(normalizeColor('rgba(176, 30, 30, 0.5)'), '#b01e1e80')
  })
})
