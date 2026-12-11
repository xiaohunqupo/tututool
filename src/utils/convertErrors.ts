export type ConvertErrorCode = 'ocr-empty' | 'ocr-failed' | 'card-miss' | 'card-failed'

export class ConvertActionError extends Error {
  code: ConvertErrorCode

  constructor(code: ConvertErrorCode) {
    super(code)
    this.name = 'ConvertActionError'
    this.code = code
  }
}
