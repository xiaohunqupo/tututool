/** Compose-mode annotate / filter / tone edits, replayed per output page. */

export type ComposeFilterSnapshot = Record<string, unknown>

export type ComposeOverlaySnapshot = Record<string, unknown>

export type ComposeSheetEdit = {
  overlays: ComposeOverlaySnapshot[]
  filters: ComposeFilterSnapshot[]
}

export function emptyComposeSheetEdit(): ComposeSheetEdit {
  return { overlays: [], filters: [] }
}

export function cloneComposeSheetEdit(edit: ComposeSheetEdit | null | undefined): ComposeSheetEdit {
  if (!edit) return emptyComposeSheetEdit()
  return {
    overlays: edit.overlays.map((item) => ({ ...item })),
    filters: edit.filters.map((item) => ({ ...item })),
  }
}

export function isComposeSheetEditEmpty(edit: ComposeSheetEdit | null | undefined): boolean {
  return !edit || (edit.overlays.length === 0 && edit.filters.length === 0)
}

/**
 * Resolve the edit applied to one output page.
 * `all` uses the shared snapshot; `page` uses that page, falling back to the shared snapshot
 * so switching from 全部 → 当页 keeps the last all-pages look until the page diverges.
 */
export function resolveComposeEditForPage(opts: {
  scope: 'page' | 'all'
  pageIndex: number
  allEdit: ComposeSheetEdit
  pageEdits: Record<string, ComposeSheetEdit>
}): ComposeSheetEdit {
  if (opts.scope === 'all') return cloneComposeSheetEdit(opts.allEdit)
  const local = opts.pageEdits[String(opts.pageIndex)]
  if (local) return cloneComposeSheetEdit(local)
  return cloneComposeSheetEdit(opts.allEdit)
}

export function clonePageEditMap(
  input: Record<string, ComposeSheetEdit> | null | undefined,
): Record<string, ComposeSheetEdit> {
  const next: Record<string, ComposeSheetEdit> = {}
  if (!input) return next
  for (const [key, edit] of Object.entries(input)) {
    next[key] = cloneComposeSheetEdit(edit)
  }
  return next
}

/** Shift per-page snapshots after a free-stitch sheet is inserted. */
export function remapPageEditMapAfterInsert(
  input: Record<string, ComposeSheetEdit> | null | undefined,
  insertAt: number,
): Record<string, ComposeSheetEdit> {
  const next: Record<string, ComposeSheetEdit> = {}
  const at = Math.max(0, Math.round(insertAt))
  for (const [key, edit] of Object.entries(input ?? {})) {
    const index = Number(key)
    if (!Number.isFinite(index)) continue
    const mapped = index >= at ? index + 1 : index
    next[String(mapped)] = cloneComposeSheetEdit(edit)
  }
  return next
}

/** Drop the removed sheet snapshot and shift later pages down. */
export function remapPageEditMapAfterRemove(
  input: Record<string, ComposeSheetEdit> | null | undefined,
  removedIndex: number,
): Record<string, ComposeSheetEdit> {
  const next: Record<string, ComposeSheetEdit> = {}
  const at = Math.max(0, Math.round(removedIndex))
  for (const [key, edit] of Object.entries(input ?? {})) {
    const index = Number(key)
    if (!Number.isFinite(index) || index === at) continue
    const mapped = index > at ? index - 1 : index
    next[String(mapped)] = cloneComposeSheetEdit(edit)
  }
  return next
}

/**
 * Empty compose sheets have no source image to read filters from.
 * Keep the previously resolved filter snapshot and only take live overlays.
 */
export function preserveComposeFiltersIfNoSource(
  snapshot: ComposeSheetEdit,
  previous: ComposeSheetEdit,
  hasSource: boolean,
): ComposeSheetEdit {
  if (hasSource) return cloneComposeSheetEdit(snapshot)
  return {
    overlays: snapshot.overlays.map((item) => ({ ...item })),
    filters: previous.filters.map((item) => ({ ...item })),
  }
}
