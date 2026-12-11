import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { colorWithOpacity, normalizeColor, splitColorOpacity } from './colorFormat.ts'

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

describe('colorWithOpacity / splitColorOpacity', () => {
  it('packs and unpacks rgb + opacity', () => {
    assert.equal(colorWithOpacity('#000000', 60), '#00000099')
    assert.equal(colorWithOpacity('#e34d59', 100), '#e34d59')
    assert.deepEqual(splitColorOpacity('#00000099'), { color: '#000000', opacity: 60 })
    assert.deepEqual(splitColorOpacity('#e34d59'), { color: '#e34d59', opacity: 100 })
  })
})
