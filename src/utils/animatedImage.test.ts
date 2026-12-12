import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bufferHasApngActl, bufferIsGif, patchApngLoop } from './animatedSniff.ts'

describe('animatedSniff', () => {
  it('detects GIF signatures', () => {
    const gif89 = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]).buffer
    const gif87 = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0, 0]).buffer
    assert.equal(bufferIsGif(gif89), true)
    assert.equal(bufferIsGif(gif87), true)
    assert.equal(bufferIsGif(new Uint8Array([0, 1, 2, 3, 4, 5]).buffer), false)
  })

  it('detects APNG acTL inside PNG', () => {
    const parts: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    parts.push(0, 0, 0, 13, ...[0x49, 0x48, 0x44, 0x52], ...new Array(13).fill(0), 0, 0, 0, 0)
    parts.push(0, 0, 0, 8, ...[0x61, 0x63, 0x54, 0x4c], 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)
    const buf = new Uint8Array(parts).buffer
    assert.equal(bufferHasApngActl(buf), true)
    assert.equal(bufferHasApngActl(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), false)
  })

  it('patches acTL num_plays and CRC stays 4 bytes', () => {
    const parts: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    // acTL first after sig for simplicity
    const data = [0, 0, 0, 2, 0, 0, 0, 0]
    parts.push(0, 0, 0, 8, ...[0x61, 0x63, 0x54, 0x4c], ...data, 1, 2, 3, 4)
    const raw = new Uint8Array(parts)
    const patched = new Uint8Array(patchApngLoop(raw.buffer, 7))
    // num_plays at data offset 8 (after length+type) + 4
    const dataOff = 8 + 8
    assert.equal(patched[dataOff + 4], 0)
    assert.equal(patched[dataOff + 5], 0)
    assert.equal(patched[dataOff + 6], 0)
    assert.equal(patched[dataOff + 7], 7)
  })
})
