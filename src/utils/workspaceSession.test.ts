import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canPersistDraft,
  createMemoryWorkspaceSessionStore,
  estimateDraftBytes,
  isWorkspaceSessionDraft,
  loadWorkspaceSession,
  saveWorkspaceSession,
  clearWorkspaceSession,
  WORKSPACE_SESSION_MAX_BYTES,
  type WorkspaceSessionDraft,
} from './workspaceSession.ts'

function makeDraft(overrides: Partial<WorkspaceSessionDraft> = {}): WorkspaceSessionDraft {
  const blob = new Blob([new Uint8Array(16)], { type: 'image/png' })
  return {
    version: 1,
    savedAt: Date.now(),
    mode: 'preview',
    dirty: false,
    image: {
      name: 'a.png',
      width: 10,
      height: 10,
      type: 'image/png',
      size: blob.size,
      blob,
    },
    pdf: null,
    ...overrides,
  }
}

describe('isWorkspaceSessionDraft', () => {
  it('accepts a valid draft', () => {
    assert.equal(isWorkspaceSessionDraft(makeDraft()), true)
  })

  it('rejects wrong version / mode / empty preview payload', () => {
    assert.equal(isWorkspaceSessionDraft({ ...makeDraft(), version: 0 }), false)
    assert.equal(isWorkspaceSessionDraft({ ...makeDraft(), mode: 'nope' }), false)
    assert.equal(
      isWorkspaceSessionDraft({ ...makeDraft(), image: null, pdf: null }),
      false,
    )
  })

  it('accepts empty PDF tool shell (no pages, no image)', () => {
    assert.equal(
      isWorkspaceSessionDraft({
        version: 1,
        savedAt: Date.now(),
        mode: 'pdf',
        dirty: false,
        image: null,
        pdf: null,
      }),
      true,
    )
    assert.equal(
      isWorkspaceSessionDraft(
        makeDraft({
          mode: 'pdf',
          image: null,
          pdf: {
            pages: [],
            stitchMode: 'template',
            layoutId: '1x1',
            paper: 'A4',
            orientation: 'portrait',
            margin: 'wide',
            marginPt: 36,
            watermarkStyle: 'none',
            watermarkMode: 'baked',
            watermarkScope: 'page',
            watermarkText: '',
            watermarkColor: '#000000',
            watermarkOpacity: 60,
            watermarkAngle: -15,
            watermarkSize: 70,
            watermarkSpacing: 40,
            watermarkPattern: 'tile',
            exportMode: 'merge',
            exportKind: 'image',
            keepOriginalText: true,
            editScope: 'page',
            sortMode: 'name',
            outputPageIndex: 0,
            freePoses: {},
            freeSheets: [],
            activeSourceId: null,
          },
        }),
      ),
      true,
    )
  })

  it('accepts empty Word compose shell', () => {
    assert.equal(
      isWorkspaceSessionDraft({
        version: 1,
        savedAt: Date.now(),
        mode: 'word',
        dirty: false,
        image: null,
        pdf: null,
      }),
      true,
    )
  })

  it('accepts empty PPT compose shell', () => {
    assert.equal(
      isWorkspaceSessionDraft({
        version: 1,
        savedAt: Date.now(),
        mode: 'ppt',
        dirty: false,
        image: null,
        pdf: null,
      }),
      true,
    )
  })
})

describe('estimateDraftBytes / canPersistDraft', () => {
  it('sums image and pdf blobs', () => {
    const pageBlob = new Blob([new Uint8Array(32)], { type: 'image/png' })
    const draft = makeDraft({
      pdf: {
        pages: [
          {
            id: 'pdf-page-1',
            name: 'p.png',
            width: 1,
            height: 1,
            seq: 1,
            blob: pageBlob,
          },
        ],
        stitchMode: 'template',
        layoutId: '1x1',
        paper: 'A4',
        orientation: 'portrait',
        margin: 'wide',
        marginPt: 36,
        watermarkStyle: 'none',
        watermarkMode: 'baked',
        watermarkScope: 'page',
        watermarkText: '',
        watermarkColor: '#000000',
        watermarkOpacity: 60,
        watermarkAngle: -15,
        watermarkSize: 70,
        watermarkSpacing: 40,
        watermarkPattern: 'tile',
        exportMode: 'merge',
        exportKind: 'image',
        keepOriginalImage: true,
        exportFontFamily: 'Microsoft YaHei',
        exportFontFileName: 'custom.ttf',
        exportFontBlob: new Blob([new Uint8Array(8)], { type: 'font/ttf' }),
        editScope: 'all',
        composeAllEdit: { overlays: [{ type: 'rect' }], filters: [{ type: 'Brightness' }] },
        composePageEdits: {},
        sortMode: 'name',
        outputPageIndex: 0,
        freePoses: {},
        freeSheets: [],
        activeSourceId: null,
      },
    })
    assert.equal(estimateDraftBytes(draft), 16 + 32 + 8)
    assert.equal(canPersistDraft(draft), true)
  })

  it('rejects drafts over the soft cap', () => {
    const huge = new Blob([new Uint8Array(1)], { type: 'image/png' })
    Object.defineProperty(huge, 'size', { value: WORKSPACE_SESSION_MAX_BYTES + 1 })
    const draft = makeDraft({
      image: {
        name: 'big.png',
        width: 1,
        height: 1,
        type: 'image/png',
        size: huge.size,
        blob: huge,
      },
    })
    assert.equal(canPersistDraft(draft), false)
  })
})

describe('memory workspace session store', () => {
  it('round-trips save / load / clear', async () => {
    const store = createMemoryWorkspaceSessionStore()
    const draft = makeDraft({ mode: 'edit', dirty: true })
    assert.equal(await saveWorkspaceSession(draft, store), true)
    const loaded = await loadWorkspaceSession(store)
    assert.ok(loaded)
    assert.equal(loaded.mode, 'edit')
    assert.equal(loaded.dirty, true)
    assert.equal(loaded.image?.name, 'a.png')
    await clearWorkspaceSession(store)
    assert.equal(await loadWorkspaceSession(store), null)
  })

  it('skips save when over size cap without throwing', async () => {
    const store = createMemoryWorkspaceSessionStore(makeDraft())
    const huge = new Blob([new Uint8Array(1)], { type: 'image/png' })
    Object.defineProperty(huge, 'size', { value: WORKSPACE_SESSION_MAX_BYTES + 1 })
    const ok = await saveWorkspaceSession(
      makeDraft({
        image: {
          name: 'big.png',
          width: 1,
          height: 1,
          type: 'image/png',
          size: huge.size,
          blob: huge,
        },
      }),
      store,
    )
    assert.equal(ok, false)
    const kept = await loadWorkspaceSession(store)
    assert.equal(kept?.image?.name, 'a.png')
  })
})
