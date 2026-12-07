import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildMarks, snapEnabled, snapToMarks } from './snapModifier.ts'

describe('snapEnabled', () => {
  it('is true with no modifiers', () => {
    assert.equal(snapEnabled({}), true)
    assert.equal(snapEnabled({ ctrlKey: false, metaKey: false }), true)
  })

  it('is false while Ctrl is held', () => {
    assert.equal(snapEnabled({ ctrlKey: true }), false)
  })

  it('is false while Meta/Cmd is held', () => {
    assert.equal(snapEnabled({ metaKey: true }), false)
  })

  it('is false when both modifiers are held', () => {
    assert.equal(snapEnabled({ ctrlKey: true, metaKey: true }), false)
  })
})

describe('buildMarks', () => {
  it('builds bipolar tone marks every 10', () => {
    const marks = buildMarks(-100, 100, 10)
    assert.equal(marks[0], -100)
    assert.equal(marks[marks.length - 1], 100)
    assert.equal(marks.length, 21)
    assert.ok(marks.includes(0))
    assert.ok(marks.includes(50))
  })

  it('builds 0..100 detail marks every 10', () => {
    assert.deepEqual(buildMarks(0, 100, 10), [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100])
  })

  it('builds angle marks every 45', () => {
    assert.deepEqual(buildMarks(-180, 180, 45), [-180, -135, -90, -45, 0, 45, 90, 135, 180])
  })

  it('returns empty for invalid step/range', () => {
    assert.deepEqual(buildMarks(0, 100, 0), [])
    assert.deepEqual(buildMarks(10, 0, 10), [])
  })
})

describe('snapToMarks', () => {
  const toneMarks = buildMarks(-100, 100, 10)
  const angleMarks = buildMarks(-180, 180, 45)

  it('snaps within tone threshold (±2)', () => {
    assert.equal(snapToMarks(8, toneMarks, 2), 10)
    assert.equal(snapToMarks(12, toneMarks, 2), 10)
    assert.equal(snapToMarks(-2, toneMarks, 2), 0)
    assert.equal(snapToMarks(2, toneMarks, 2), 0)
  })

  it('keeps fine values outside the tone band', () => {
    assert.equal(snapToMarks(7, toneMarks, 2), 7)
    assert.equal(snapToMarks(13, toneMarks, 2), 13)
    assert.equal(snapToMarks(25, toneMarks, 2), 25)
  })

  it('snaps within angle threshold (±4)', () => {
    assert.equal(snapToMarks(3, angleMarks, 4), 0)
    assert.equal(snapToMarks(-3, angleMarks, 4), 0)
    assert.equal(snapToMarks(42, angleMarks, 4), 45)
    assert.equal(snapToMarks(88, angleMarks, 4), 90)
  })

  it('keeps fine angles outside the band', () => {
    assert.equal(snapToMarks(5, angleMarks, 4), 5)
    assert.equal(snapToMarks(20, angleMarks, 4), 20)
  })

  it('rounds before comparing', () => {
    assert.equal(snapToMarks(9.6, toneMarks, 2), 10)
    assert.equal(snapToMarks(7.4, toneMarks, 2), 7)
  })

  it('handles empty marks safely', () => {
    assert.equal(snapToMarks(12.6, [], 2), 13)
  })
})
