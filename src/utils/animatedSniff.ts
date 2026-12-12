/** PNG signature bytes. */
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let s = ''
  for (let i = 0; i < len; i++) s += String.fromCharCode(bytes[offset + i] ?? 0)
  return s
}

/** True when buffer is PNG and contains an `acTL` chunk (APNG). */
export function bufferHasApngActl(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 8) return false
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIG[i]) return false
  }
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset]! << 24) |
        (bytes[offset + 1]! << 16) |
        (bytes[offset + 2]! << 8) |
        bytes[offset + 3]!) >>>
      0
    const type = readAscii(bytes, offset + 4, 4)
    if (type === 'acTL') return true
    if (type === 'IEND') break
    offset += 12 + length
  }
  return false
}

export function bufferIsGif(buffer: ArrayBuffer): boolean {
  const b = new Uint8Array(buffer)
  if (b.length < 6) return false
  const sig = String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!, b[4]!, b[5]!)
  return sig === 'GIF87a' || sig === 'GIF89a'
}

export function readAsciiChunkType(bytes: Uint8Array, offset: number): string {
  return readAscii(bytes, offset, 4)
}

/** Patch `acTL.num_plays` (0 = infinite). Returns same buffer when no acTL. */
export function patchApngLoop(buffer: ArrayBuffer, loop: number): ArrayBuffer {
  const bytes = new Uint8Array(buffer)
  let offset = 8
  const plays = Math.max(0, Math.min(0xffff_ffff, loop | 0))
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset]! << 24) |
        (bytes[offset + 1]! << 16) |
        (bytes[offset + 2]! << 8) |
        bytes[offset + 3]!) >>>
      0
    const type = readAscii(bytes, offset + 4, 4)
    if (type === 'acTL' && length >= 8) {
      const dataOff = offset + 8
      bytes[dataOff + 4] = (plays >>> 24) & 0xff
      bytes[dataOff + 5] = (plays >>> 16) & 0xff
      bytes[dataOff + 6] = (plays >>> 8) & 0xff
      bytes[dataOff + 7] = plays & 0xff
      const crcBuf = bytes.subarray(offset + 4, offset + 8 + length)
      const crc = crc32(crcBuf)
      const crcOff = offset + 8 + length
      bytes[crcOff] = (crc >>> 24) & 0xff
      bytes[crcOff + 1] = (crc >>> 16) & 0xff
      bytes[crcOff + 2] = (crc >>> 8) & 0xff
      bytes[crcOff + 3] = crc & 0xff
      return bytes.buffer
    }
    if (type === 'IEND') break
    offset += 12 + length
  }
  return buffer
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    c ^= data[i]!
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
  }
  return (c ^ 0xffffffff) >>> 0
}
