import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  isBundledPdfFont,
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
})
