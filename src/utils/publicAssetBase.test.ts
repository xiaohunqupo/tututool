import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  getPublicAssetBase,
  resolvePublicAssetUrl,
  setPublicAssetBase,
} from './publicAssetBase.ts'

afterEach(() => {
  setPublicAssetBase(null)
})

describe('publicAssetBase', () => {
  it('defaults to a relative fonts path', () => {
    assert.equal(getPublicAssetBase(), './')
    assert.equal(resolvePublicAssetUrl('fonts/LXGW975HazyGoSC-Regular.ttf'), './fonts/LXGW975HazyGoSC-Regular.ttf')
  })

  it('lets the host set the base directory', () => {
    setPublicAssetBase('/vendor/tututool')
    assert.equal(getPublicAssetBase(), '/vendor/tututool/')
    assert.equal(
      resolvePublicAssetUrl('fonts/LXGW975HazyGoSC-Regular.ttf'),
      '/vendor/tututool/fonts/LXGW975HazyGoSC-Regular.ttf',
    )
  })

  it('strips a leading slash on the relative asset path', () => {
    assert.equal(resolvePublicAssetUrl('/fonts/a.ttf', 'https://cdn.example/tt'), 'https://cdn.example/tt/fonts/a.ttf')
  })
})
