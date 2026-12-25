import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canQueryLocalFonts,
  isBundledPdfFont,
  loadPdfExportFontBytes,
  PDF_BUNDLED_FONT,
  pickRegularLocalFont,
} from './pdfExportFont.ts'

describe('pdfExportFont', () => {
  it('treats empty, sans-serif, and the bundled id as the official open face', () => {
    assert.equal(isBundledPdfFont(''), true)
    assert.equal(isBundledPdfFont('sans-serif'), true)
    assert.equal(isBundledPdfFont(PDF_BUNDLED_FONT), true)
    assert.equal(isBundledPdfFont('Microsoft YaHei'), false)
  })

  it('prefers the regular face of the chosen family', () => {
    const hit = pickRegularLocalFont(
      [
        {
          family: 'Microsoft YaHei',
          fullName: 'Microsoft YaHei Bold',
          postscriptName: 'MicrosoftYaHei-Bold',
          style: 'Bold',
          blob: async () => new Blob(),
        },
        {
          family: 'Microsoft YaHei',
          fullName: 'Microsoft YaHei',
          postscriptName: 'MicrosoftYaHei',
          style: 'Regular',
          blob: async () => new Blob(),
        },
      ],
      'Microsoft YaHei',
    )
    assert.equal(hit?.postscriptName, 'MicrosoftYaHei')
  })

  it('falls back to the bundled face when a local family cannot be read', async () => {
    const loaded = await loadPdfExportFontBytes('Microsoft YaHei')
    if (!canQueryLocalFonts()) {
      assert.equal(loaded.bytes, null)
      assert.equal(loaded.fallback, true)
      return
    }
    assert.equal(typeof loaded.fallback, 'boolean')
  })

  it('prefers user-supplied font bytes over the family name', async () => {
    const fileBytes = new Uint8Array(1200)
    const loaded = await loadPdfExportFontBytes('Microsoft YaHei', fileBytes)
    assert.equal(loaded.bytes, fileBytes)
    assert.equal(loaded.fallback, false)
  })
})
