import type { WorkspaceMode } from '@/types'
import type {
  PdfExportKind,
  PdfExportMode,
  PdfLayoutId,
  PdfMarginPreset,
  PdfOrientation,
  PdfPaperSize,
  PdfStitchMode,
  PdfWatermarkMode,
  PdfWatermarkPattern,
  PdfWatermarkScope,
  PdfWatermarkStyle,
} from '@/utils/pdfLayouts'

export const WORKSPACE_SESSION_VERSION = 1 as const
export const WORKSPACE_SESSION_DB = 'tututool-workspace'
export const WORKSPACE_SESSION_STORE = 'session'
export const WORKSPACE_SESSION_KEY = 'draft'
/** Soft cap — skip write when source blobs exceed this (keep previous draft). */
export const WORKSPACE_SESSION_MAX_BYTES = 100 * 1024 * 1024

export type WorkspaceSessionImage = {
  name: string
  width: number
  height: number
  type: string
  size: number
  blob: Blob
}

export type WorkspaceSessionPdfPage = {
  id: string
  name: string
  width: number
  height: number
  seq: number
  blob: Blob
}

export type WorkspaceSessionFreePose = {
  left: number
  top: number
  scaleX: number
  scaleY: number
  angle: number
}

export type WorkspaceSessionPdf = {
  pages: WorkspaceSessionPdfPage[]
  stitchMode: PdfStitchMode
  layoutId: PdfLayoutId
  paper: PdfPaperSize
  orientation: PdfOrientation
  margin: PdfMarginPreset
  marginPt: number
  watermarkStyle: PdfWatermarkStyle
  watermarkMode: PdfWatermarkMode
  /** Absent in older drafts → hydrate as `page`. */
  watermarkScope?: PdfWatermarkScope
  watermarkText: string
  watermarkColor: string
  watermarkOpacity: number
  watermarkAngle: number
  watermarkSize: number
  watermarkSpacing: number
  watermarkPattern: PdfWatermarkPattern
  exportMode: PdfExportMode
  exportKind: PdfExportKind
  keepOriginalText?: boolean
  keepOriginalImage?: boolean
  exportFontFamily?: string
  exportFontFileName?: string
  exportFontBlob?: Blob | null
  editScope: 'page' | 'all'
  composeAllEdit?: { overlays: Record<string, unknown>[]; filters: Record<string, unknown>[] }
  composePageEdits?: Record<
    string,
    { overlays: Record<string, unknown>[]; filters: Record<string, unknown>[] }
  >
  sortMode: 'custom' | 'name' | 'nameDesc'
  outputPageIndex: number
  freePoses: Record<string, WorkspaceSessionFreePose>
  freeSheets: string[][]
  activeSourceId: string | null
}

export type WorkspaceSessionDraft = {
  version: typeof WORKSPACE_SESSION_VERSION
  savedAt: number
  mode: WorkspaceMode
  dirty: boolean
  image: WorkspaceSessionImage | null
  pdf: WorkspaceSessionPdf | null
}

export type WorkspaceSessionStore = {
  get(): Promise<WorkspaceSessionDraft | null>
  set(draft: WorkspaceSessionDraft): Promise<void>
  clear(): Promise<void>
}

const MODES: ReadonlySet<string> = new Set(['preview', 'edit', 'pdf', 'word', 'ppt'])

export function estimateDraftBytes(draft: WorkspaceSessionDraft): number {
  let total = 0
  if (draft.image) total += draft.image.blob.size
  if (draft.pdf) {
    for (const page of draft.pdf.pages) total += page.blob.size
    if (draft.pdf.exportFontBlob) total += draft.pdf.exportFontBlob.size
  }
  return total
}

export function canPersistDraft(draft: WorkspaceSessionDraft): boolean {
  return estimateDraftBytes(draft) <= WORKSPACE_SESSION_MAX_BYTES
}

export function isWorkspaceSessionDraft(value: unknown): value is WorkspaceSessionDraft {
  if (!value || typeof value !== 'object') return false
  const d = value as Record<string, unknown>
  if (d.version !== WORKSPACE_SESSION_VERSION) return false
  if (typeof d.savedAt !== 'number' || !Number.isFinite(d.savedAt)) return false
  if (typeof d.mode !== 'string' || !MODES.has(d.mode)) return false
  if (typeof d.dirty !== 'boolean') return false
  if (d.image != null && !isSessionImage(d.image)) return false
  if (d.pdf != null && !isSessionPdf(d.pdf)) return false
  // Compose tool shell (empty source list) is a valid session; preview/edit need content.
  if (!d.image && !d.pdf && d.mode !== 'pdf' && d.mode !== 'word' && d.mode !== 'ppt') {
    return false
  }
  return true
}

function isSessionImage(value: unknown): value is WorkspaceSessionImage {
  if (!value || typeof value !== 'object') return false
  const img = value as Record<string, unknown>
  return (
    typeof img.name === 'string' &&
    typeof img.width === 'number' &&
    typeof img.height === 'number' &&
    typeof img.type === 'string' &&
    typeof img.size === 'number' &&
    img.blob instanceof Blob
  )
}

function isSessionPdf(value: unknown): value is WorkspaceSessionPdf {
  if (!value || typeof value !== 'object') return false
  const pdf = value as Record<string, unknown>
  if (!Array.isArray(pdf.pages)) return false
  for (const page of pdf.pages) {
    if (!page || typeof page !== 'object') return false
    const p = page as Record<string, unknown>
    if (
      typeof p.id !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.width !== 'number' ||
      typeof p.height !== 'number' ||
      typeof p.seq !== 'number' ||
      !(p.blob instanceof Blob)
    ) {
      return false
    }
  }
  return typeof pdf.stitchMode === 'string' && typeof pdf.layoutId === 'string'
}

export function createMemoryWorkspaceSessionStore(
  initial: WorkspaceSessionDraft | null = null,
): WorkspaceSessionStore {
  let draft = initial
  return {
    async get() {
      return draft
    },
    async set(next) {
      draft = next
    },
    async clear() {
      draft = null
    },
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'))
      return
    }
    const req = indexedDB.open(WORKSPACE_SESSION_DB, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(WORKSPACE_SESSION_STORE)) {
        db.createObjectStore(WORKSPACE_SESSION_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'))
  })
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('indexedDB request failed'))
  })
}

export function createIndexedDbWorkspaceSessionStore(): WorkspaceSessionStore {
  return {
    async get() {
      const db = await openDb()
      try {
        const tx = db.transaction(WORKSPACE_SESSION_STORE, 'readonly')
        const store = tx.objectStore(WORKSPACE_SESSION_STORE)
        const raw = await idbRequest(store.get(WORKSPACE_SESSION_KEY))
        return isWorkspaceSessionDraft(raw) ? raw : null
      } finally {
        db.close()
      }
    },
    async set(draft) {
      const db = await openDb()
      try {
        const tx = db.transaction(WORKSPACE_SESSION_STORE, 'readwrite')
        const store = tx.objectStore(WORKSPACE_SESSION_STORE)
        await idbRequest(store.put(draft, WORKSPACE_SESSION_KEY))
      } finally {
        db.close()
      }
    },
    async clear() {
      const db = await openDb()
      try {
        const tx = db.transaction(WORKSPACE_SESSION_STORE, 'readwrite')
        const store = tx.objectStore(WORKSPACE_SESSION_STORE)
        await idbRequest(store.delete(WORKSPACE_SESSION_KEY))
      } finally {
        db.close()
      }
    },
  }
}

let defaultStore: WorkspaceSessionStore | null = null

export function getWorkspaceSessionStore(): WorkspaceSessionStore {
  if (!defaultStore) {
    defaultStore =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbWorkspaceSessionStore()
        : createMemoryWorkspaceSessionStore()
  }
  return defaultStore
}

/** Test helper — swap the singleton store. */
export function setWorkspaceSessionStoreForTests(store: WorkspaceSessionStore | null) {
  defaultStore = store
}

export async function loadWorkspaceSession(
  store: WorkspaceSessionStore = getWorkspaceSessionStore(),
): Promise<WorkspaceSessionDraft | null> {
  try {
    return await store.get()
  } catch {
    return null
  }
}

export async function saveWorkspaceSession(
  draft: WorkspaceSessionDraft,
  store: WorkspaceSessionStore = getWorkspaceSessionStore(),
): Promise<boolean> {
  if (!canPersistDraft(draft)) return false
  try {
    await store.set(draft)
    return true
  } catch {
    return false
  }
}

export async function clearWorkspaceSession(
  store: WorkspaceSessionStore = getWorkspaceSessionStore(),
): Promise<void> {
  try {
    await store.clear()
  } catch {
    // ignore
  }
}
