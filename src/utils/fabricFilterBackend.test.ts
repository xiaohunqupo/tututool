import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CPU_FILTER_TILE,
  DSLR_TEXTURE_FLOOR,
  FILTER_TILE_OVERLAP,
  filterTextureEdgeForImage,
  prepareFilterTargetCanvas,
} from './fabricFilterBackend.ts'

describe('DSLR texture floor', () => {
  it('is above common 4K / APS-C long edges', () => {
    assert.ok(DSLR_TEXTURE_FLOOR >= 8192)
    assert.ok(DSLR_TEXTURE_FLOOR > 4000)
    assert.ok(DSLR_TEXTURE_FLOOR > 6000)
  })

  it('keeps tile overlap for blur seams', () => {
    assert.ok(FILTER_TILE_OVERLAP >= 16)
  })

  it('CPU tiles stay under Fabric’s default 4096 WebGL ceiling', () => {
    assert.ok(CPU_FILTER_TILE <= 4096)
    assert.ok(CPU_FILTER_TILE + FILTER_TILE_OVERLAP * 2 <= 4096)
  })
})

describe('filterTextureEdgeForImage', () => {
  it('uses fabric width/height when no element', () => {
    assert.equal(filterTextureEdgeForImage({ width: 5000, height: 3000 }), 5000)
    assert.equal(filterTextureEdgeForImage({ width: 800, height: 1200 }), 1200)
  })

  it('prefers naturalWidth from an image-like element', () => {
    const edge = filterTextureEdgeForImage({
      width: 100,
      height: 100,
      getElement: () =>
        ({
          naturalWidth: 5200,
          naturalHeight: 3600,
          width: 100,
          height: 100,
        }) as unknown as HTMLImageElement,
    })
    assert.equal(edge, 5200)
  })

  it('covers a typical DSLR still long edge', () => {
    assert.equal(
      filterTextureEdgeForImage({ width: 6000, height: 4000 }),
      6000,
    )
  })
})

describe('prepareFilterTargetCanvas', () => {
  it('resets a leftover flip transform so the next pass can draw', () => {
    // Unit runner has no DOM — only assert when Canvas 2D is available.
    if (typeof document === 'undefined') return
    const target = document.createElement('canvas')
    target.width = 32
    target.height = 32
    const dirty = target.getContext('2d')
    if (!dirty || typeof dirty.setTransform !== 'function') return
    // Simulate WebGLFilterBackend.copyGLTo2D leftover state.
    dirty.translate(0, target.height)
    dirty.scale(1, -1)

    const ctx = prepareFilterTargetCanvas(target, 32, 32)
    assert.ok(ctx)
    const m = ctx!.getTransform()
    assert.equal(m.a, 1)
    assert.equal(m.b, 0)
    assert.equal(m.c, 0)
    assert.equal(m.d, 1)
    assert.equal(m.e, 0)
    assert.equal(m.f, 0)
  })
})
