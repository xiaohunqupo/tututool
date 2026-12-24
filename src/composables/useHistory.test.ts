import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createHistory, type HistoryFlags } from './useHistory.ts'

type FakeState = { json: string; loads: string[] }

function fakeCanvas(state: FakeState) {
  return {
    toObject() {
      return JSON.parse(state.json)
    },
    async loadFromJSON(json: string | object) {
      const next = typeof json === 'string' ? json : JSON.stringify(json)
      state.loads.push(next)
      // Apply after a tick so mid-restore races are observable (like Fabric decode).
      await new Promise<void>((resolve) => setTimeout(resolve, 5))
      state.json = next
    },
    requestRenderAll() {},
  }
}

function trackFlags() {
  const flags: HistoryFlags = { canUndo: false, canRedo: false }
  return {
    flags,
    onFlags(next: HistoryFlags) {
      flags.canUndo = next.canUndo
      flags.canRedo = next.canRedo
    },
  }
}

describe('createHistory undo / redo', () => {
  it('seeds baseline without enabling undo', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const { flags, onFlags } = trackFlags()
    const history = createHistory(() => fakeCanvas(state), { onFlags })

    history.reset(history.snapshot(fakeCanvas(state)))
    await history.push()

    assert.equal(history.depths().undo, 1)
    assert.equal(flags.canUndo, false)
    assert.equal(flags.canRedo, false)
  })

  it('enables undo after a distinct edit, then restores previous state', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const { flags, onFlags } = trackFlags()
    let restores = 0
    const history = createHistory(() => fakeCanvas(state), {
      onFlags,
      onRestore: () => {
        restores += 1
      },
    })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    assert.equal(flags.canUndo, true)
    assert.equal(flags.canRedo, false)

    await history.undo()
    assert.equal(state.json, '{"v":1}')
    assert.equal(flags.canUndo, false)
    assert.equal(flags.canRedo, true)
    assert.equal(restores, 1)
  })

  it('redoes after undo', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const { flags, onFlags } = trackFlags()
    const history = createHistory(() => fakeCanvas(state), { onFlags })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    state.json = '{"v":3}'
    await history.push()

    await history.undo()
    assert.equal(state.json, '{"v":2}')
    await history.undo()
    assert.equal(state.json, '{"v":1}')
    assert.equal(flags.canUndo, false)
    assert.equal(flags.canRedo, true)

    await history.redo()
    assert.equal(state.json, '{"v":2}')
    await history.redo()
    assert.equal(state.json, '{"v":3}')
    assert.equal(flags.canUndo, true)
    assert.equal(flags.canRedo, false)
  })

  it('clears redo when a new edit is pushed after undo', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const { flags, onFlags } = trackFlags()
    const history = createHistory(() => fakeCanvas(state), { onFlags })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    await history.undo()
    assert.equal(flags.canRedo, true)

    state.json = '{"v":9}'
    await history.push()
    assert.equal(flags.canRedo, false)
    assert.equal(history.depths().redo, 0)

    await history.redo()
    assert.equal(state.json, '{"v":9}')
  })

  it('ignores duplicate snapshots', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const history = createHistory(() => fakeCanvas(state), { onFlags: () => undefined })

    history.reset(history.snapshot(fakeCanvas(state)))
    await history.push()
    await history.push()
    await history.push()
    assert.equal(history.depths().undo, 1)
  })

  it('ignores push while restore is in flight', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const history = createHistory(() => fakeCanvas(state), { onFlags: () => undefined })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    assert.equal(history.depths().undo, 2)

    const undoP = history.undo()
    // Wait until loadFromJSON has started so `locked` is true.
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
    state.json = '{"v":"corrupt"}'
    await history.push()
    assert.equal(history.depths().undo, 1, 'push during restore must not grow the stack')
    await undoP

    assert.equal(state.json, '{"v":1}')
    assert.deepEqual(state.loads, ['{"v":1}'])
  })

  it('serializes rapid undo so restores do not interleave', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const history = createHistory(() => fakeCanvas(state), { onFlags: () => undefined })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    state.json = '{"v":3}'
    await history.push()
    state.json = '{"v":4}'
    await history.push()

    await Promise.all([history.undo(), history.undo(), history.undo()])

    assert.equal(state.json, '{"v":1}')
    assert.equal(history.depths().undo, 1)
    assert.equal(history.depths().redo, 3)
    assert.deepEqual(state.loads, ['{"v":3}', '{"v":2}', '{"v":1}'])
  })

  it('caps undo stack length at 40', async () => {
    const state: FakeState = { json: '{"v":0}', loads: [] }
    const history = createHistory(() => fakeCanvas(state), { onFlags: () => undefined })
    history.reset(history.snapshot(fakeCanvas(state)))

    for (let i = 1; i <= 45; i += 1) {
      state.json = JSON.stringify({ v: i })
      await history.push()
    }

    assert.equal(history.depths().undo, 40)
  })

  it('reset clears redo and can seed a new baseline', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const { flags, onFlags } = trackFlags()
    const history = createHistory(() => fakeCanvas(state), { onFlags })

    history.reset(history.snapshot(fakeCanvas(state)))
    state.json = '{"v":2}'
    await history.push()
    await history.undo()
    assert.equal(flags.canRedo, true)

    state.json = '{"v":10}'
    history.reset(history.snapshot(fakeCanvas(state)))
    assert.equal(history.depths().undo, 1)
    assert.equal(history.depths().redo, 0)
    assert.equal(flags.canUndo, false)
    assert.equal(flags.canRedo, false)
  })

  it('no-ops undo / redo when stacks are empty', async () => {
    const state: FakeState = { json: '{"v":1}', loads: [] }
    const history = createHistory(() => fakeCanvas(state), { onFlags: () => undefined })
    history.reset(history.snapshot(fakeCanvas(state)))

    await history.undo()
    await history.redo()
    assert.equal(state.json, '{"v":1}')
    assert.equal(state.loads.length, 0)
  })
})
