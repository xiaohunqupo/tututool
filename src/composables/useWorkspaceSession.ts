import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useAnimationStore } from '@/stores/animation'
import { useEditorStore } from '@/stores/editor'
import { usePdfConvertStore } from '@/stores/pdfConvert'
import { useWorkspaceStore } from '@/stores/workspace'
import type { ExportFormat } from '@/types'
import { detectAnimatedKind, mimeForAnimatedKind } from '@/utils/animatedImage'
import {
  clearWorkspaceSession,
  loadWorkspaceSession,
  saveWorkspaceSession,
  type WorkspaceSessionDraft,
} from '@/utils/workspaceSession'

type SessionApi = {
  exportBlob: (mime: ExportFormat, quality?: number) => Promise<Blob>
  loadFromUrl: (url: string) => Promise<void>
  /** Optional: commit crop/annotations before session snapshot. */
  commitPendingEdits?: () => Promise<void>
  setInteractive: (on: boolean) => void
  fitToView: () => void
}

type UseWorkspaceSessionOptions = {
  /** Standalone app only — skip when embedded / host-provided file. */
  enabled: Ref<boolean> | (() => boolean)
  api: SessionApi
  /** Rebuild PDF stage after pages/settings hydrate. */
  refreshPdfCompose: () => Promise<void>
  /** Snapshot live compose overlays/filters into the store before persist. */
  captureComposeEdits?: () => void
  onRestored?: () => void
}

function isEnabled(enabled: UseWorkspaceSessionOptions['enabled']) {
  return typeof enabled === 'function' ? enabled() : enabled.value
}

export function useWorkspaceSession(options: UseWorkspaceSessionOptions) {
  const workspace = useWorkspaceStore()
  const editor = useEditorStore()
  const pdfConvert = usePdfConvertStore()
  const animation = useAnimationStore()

  /** True until the first restore attempt finishes — hide empty chrome to avoid flash. */
  const booting = ref(isEnabled(options.enabled))
  let restoring = false
  let persistTimer: ReturnType<typeof setTimeout> | null = null
  let persistChain: Promise<void> = Promise.resolve()
  let disposed = false

  function finishBoot() {
    booting.value = false
  }

  async function blobFromObjectUrl(url: string): Promise<Blob> {
    const res = await fetch(url)
    return res.blob()
  }

  async function captureImageBlob(): Promise<Blob | null> {
    if (animation.active) {
      try {
        // Never re-bake / re-encode while the transport is playing — that revokes
        // frame object URLs mid-swap and freezes the edit-page preview.
        if (animation.playing) {
          return await animation.encodeCurrent()
        }
        if (workspace.mode === 'edit' && workspace.dirty) {
          await options.api.commitPendingEdits?.()
          const png = await options.api.exportBlob('image/png', 1)
          await animation.bakeBlobToSelection(png)
        }
        return await animation.encodeCurrent()
      } catch {
        // Fall through.
      }
    }
    if (workspace.mode === 'edit' && workspace.dirty) {
      try {
        return await options.api.exportBlob('image/png', 1)
      } catch {
        // Fall through to object URL snapshot.
      }
    }
    if (!workspace.objectUrl) return null
    try {
      return await blobFromObjectUrl(workspace.objectUrl)
    } catch {
      return null
    }
  }

  async function buildDraft(): Promise<WorkspaceSessionDraft | null> {
    if (!isEnabled(options.enabled) || restoring || disposed) return null

    options.captureComposeEdits?.()
    const inCompose =
      workspace.mode === 'pdf' || workspace.mode === 'word' || workspace.mode === 'ppt'
    const hasPdfPages = pdfConvert.pageCount > 0
    const imageBlob = workspace.hasImage ? await captureImageBlob() : null
    // Keep an empty compose tool open across refresh; otherwise require content.
    if (!imageBlob && !hasPdfPages && !inCompose) return null

    const meta = workspace.meta
    const image =
      imageBlob && meta
        ? {
            name: meta.name || workspace.fileName || 'image.png',
            width: meta.width,
            height: meta.height,
            type: imageBlob.type || meta.type || 'image/png',
            size: imageBlob.size,
            blob: imageBlob,
          }
        : imageBlob
          ? {
              name: workspace.fileName || 'image.png',
              width: workspace.canvasWidth || 0,
              height: workspace.canvasHeight || 0,
              type: imageBlob.type || 'image/png',
              size: imageBlob.size,
              blob: imageBlob,
            }
          : null

    // After a dirty edit export, dimensions may differ from meta — prefer bitmap when possible.
    if (image && workspace.mode === 'edit' && workspace.dirty && imageBlob) {
      try {
        const bmp = await createImageBitmap(imageBlob)
        image.width = bmp.width
        image.height = bmp.height
        bmp.close()
      } catch {
        // keep prior size
      }
    }

    return {
      version: 1,
      savedAt: Date.now(),
      mode: workspace.mode,
      dirty: workspace.dirty,
      image,
      // Always snapshot while in compose mode so an empty list + layout settings survive refresh.
      pdf: inCompose || hasPdfPages ? pdfConvert.snapshotForSession() : null,
    }
  }

  function enqueuePersist(task: () => Promise<void>) {
    persistChain = persistChain.then(task).catch(() => undefined)
    return persistChain
  }

  async function persistNow() {
    if (!isEnabled(options.enabled) || restoring || disposed) return
    // Defer while playing — a mid-play bake revokes blob URLs and stalls the stage.
    if (animation.playing) return
    const draft = await buildDraft()
    if (!draft) {
      if (
        !workspace.hasImage &&
        pdfConvert.pageCount === 0 &&
        workspace.mode !== 'pdf' &&
        workspace.mode !== 'word' &&
        workspace.mode !== 'ppt'
      ) {
        await clearWorkspaceSession()
      }
      return
    }
    if (animation.playing) return
    await saveWorkspaceSession(draft)
  }

  function schedulePersist(delayMs = 450) {
    if (!isEnabled(options.enabled) || restoring || disposed) return
    if (animation.playing) return
    if (persistTimer) clearTimeout(persistTimer)
    persistTimer = setTimeout(() => {
      persistTimer = null
      if (animation.playing) return
      void enqueuePersist(persistNow)
    }, delayMs)
  }

  async function clearSession() {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    await enqueuePersist(async () => {
      await clearWorkspaceSession()
    })
  }

  async function applyImage(image: NonNullable<WorkspaceSessionDraft['image']>) {
    const kind = await detectAnimatedKind(image.blob)
    if (kind) {
      await animation.loadFromBlob(image.blob)
      const frame = animation.activeFrame
      if (!frame) throw new Error('动画会话无有效帧')
      const res = await fetch(frame.url)
      const png = await res.blob()
      const url = URL.createObjectURL(png)
      workspace.setImage(
        {
          name: image.name,
          width: frame.width,
          height: frame.height,
          size: image.size || image.blob.size,
          type: mimeForAnimatedKind(kind),
        },
        url,
      )
      await options.api.loadFromUrl(url)
      return
    }
    animation.clearFrames()
    const url = URL.createObjectURL(image.blob)
    workspace.setImage(
      {
        name: image.name,
        width: image.width,
        height: image.height,
        size: image.size || image.blob.size,
        type: image.type || image.blob.type || 'image/png',
      },
      url,
    )
    await options.api.loadFromUrl(url)
  }

  async function restore() {
    if (!isEnabled(options.enabled) || disposed) {
      finishBoot()
      return false
    }

    restoring = true
    let restored = false
    try {
      const draft = await loadWorkspaceSession()
      if (!draft) return false

      // Mode shell first so chrome matches before the boot overlay lifts.
      const mode = draft.mode
      if (mode === 'edit') {
        workspace.setMode('edit')
        editor.activeTool = 'common'
      } else if (mode === 'pdf' || mode === 'word' || mode === 'ppt') {
        workspace.setMode(mode)
        editor.activeTool = 'pdfLayout'
      } else {
        workspace.setMode('preview')
        editor.activeTool = null
      }

      if (draft.image) {
        await applyImage(draft.image)
        if (draft.dirty) workspace.markDirty(true)
      }

      // Hydrate even with zero pages so empty compose tool + layout settings return.
      if (draft.pdf) {
        pdfConvert.hydrateFromSession(draft.pdf)
      }

      if (mode === 'pdf' || mode === 'word' || mode === 'ppt') {
        options.api.setInteractive(true)
        await options.refreshPdfCompose()
      } else if (mode === 'edit') {
        options.api.setInteractive(true)
      } else {
        options.api.setInteractive(false)
      }

      await Promise.resolve()
      options.api.fitToView()
      restored = true
      return true
    } catch {
      await clearWorkspaceSession()
      return false
    } finally {
      restoring = false
      finishBoot()
      if (restored) options.onRestored?.()
    }
  }

  function onLifecyclePersist() {
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    void enqueuePersist(persistNow)
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') onLifecyclePersist()
  }

  onMounted(() => {
    window.addEventListener('pagehide', onLifecyclePersist)
    document.addEventListener('visibilitychange', onVisibilityChange)
  })

  onBeforeUnmount(() => {
    disposed = true
    if (persistTimer) clearTimeout(persistTimer)
    window.removeEventListener('pagehide', onLifecyclePersist)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  // Flush deferred session write after playback stops.
  watch(
    () => animation.playing,
    (playing, wasPlaying) => {
      if (wasPlaying && !playing) schedulePersist(300)
    },
  )

  // Persist when the durable workspace surface changes.
  watch(
    () =>
      [
        workspace.mode,
        workspace.dirty,
        workspace.contentRevision,
        workspace.fileName,
        workspace.meta?.width,
        workspace.meta?.height,
        workspace.meta?.size,
        workspace.objectUrl,
        pdfConvert.pages.map((p) => `${p.id}:${p.seq}:${p.blob.size}`).join(','),
        pdfConvert.stitchMode,
        pdfConvert.layoutId,
        pdfConvert.paper,
        pdfConvert.orientation,
        pdfConvert.margin,
        pdfConvert.marginPt,
        pdfConvert.exportMode,
        pdfConvert.exportKind,
        pdfConvert.keepOriginalText,
        pdfConvert.keepOriginalImage,
        pdfConvert.exportFontFamily,
        pdfConvert.exportFontFileName,
        pdfConvert.outputPageIndex,
        pdfConvert.sortMode,
        pdfConvert.activeSourceId,
        pdfConvert.editScope,
        JSON.stringify(pdfConvert.composeAllEdit),
        JSON.stringify(pdfConvert.composePageEdits),
        pdfConvert.freeSheets.map((s) => s.join('+')).join('|'),
        JSON.stringify(pdfConvert.freePoses),
        pdfConvert.watermarkStyle,
        pdfConvert.watermarkText,
        pdfConvert.watermarkColor,
        pdfConvert.watermarkOpacity,
        pdfConvert.watermarkAngle,
        pdfConvert.watermarkSize,
        pdfConvert.watermarkSpacing,
        pdfConvert.watermarkPattern,
        pdfConvert.watermarkScope,
      ] as const,
    () => schedulePersist(),
  )

  return {
    booting,
    restore,
    finishBoot,
    schedulePersist,
    persistNow: () => enqueuePersist(persistNow),
    clearSession,
    get restoring() {
      return restoring
    },
  }
}
