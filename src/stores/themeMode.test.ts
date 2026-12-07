import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { applyThemeMode, resolveDark } from './theme.ts'

describe('resolveDark', () => {
  it('respects explicit dark / light', () => {
    assert.equal(resolveDark('dark'), true)
    assert.equal(resolveDark('light'), false)
  })

  it('uses media query for system', () => {
    assert.equal(resolveDark('system', true), true)
    assert.equal(resolveDark('system', false), false)
  })
})

describe('applyThemeMode', () => {
  function fakeEl() {
    const attrs = new Map<string, string>()
    return {
      setAttribute(name: string, value: string) {
        attrs.set(name, value)
      },
      removeAttribute(name: string) {
        attrs.delete(name)
      },
      getAttribute(name: string) {
        return attrs.get(name) ?? null
      },
    }
  }

  it('sets theme-mode=dark on the given island root', () => {
    const island = fakeEl()
    applyThemeMode('dark', island as unknown as Element)
    assert.equal(island.getAttribute('theme-mode'), 'dark')
  })

  it('clears theme-mode for light', () => {
    const island = fakeEl()
    applyThemeMode('dark', island as unknown as Element)
    applyThemeMode('light', island as unknown as Element)
    assert.equal(island.getAttribute('theme-mode'), null)
  })

  it('does not require document when an island root is provided', () => {
    const island = fakeEl()
    assert.doesNotThrow(() => applyThemeMode('dark', island as unknown as Element, true))
    assert.equal(island.getAttribute('theme-mode'), 'dark')
  })
})
