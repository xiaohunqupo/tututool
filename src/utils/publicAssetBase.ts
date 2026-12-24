/** Host-overridable root for shipped public assets (fonts, tessdata, tesseract). */

type BaseListener = () => void

let assetBase = './'
const listeners = new Set<BaseListener>()

function normalizeBase(base: string | null | undefined): string {
  const raw = (base ?? '').trim()
  if (!raw) return './'
  if (raw === '.' || raw === './') return './'
  return raw.endsWith('/') ? raw : `${raw}/`
}

/** Current public-asset base. Default is relative `./`. */
export function getPublicAssetBase(): string {
  return assetBase
}

/**
 * Set the directory that contains `fonts/`, `tessdata/`, and `tesseract/`.
 * Pass `null` / `''` to restore the relative default `./`.
 */
export function setPublicAssetBase(base: string | null | undefined) {
  const next = normalizeBase(base)
  if (next === assetBase) return
  assetBase = next
  for (const listener of listeners) listener()
}

export function onPublicAssetBaseChange(listener: BaseListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Join a relative public path onto the current (or given) base. */
export function resolvePublicAssetUrl(path: string, base = assetBase): string {
  const rel = path.replace(/^\.\//, '').replace(/^\/+/, '')
  const root = normalizeBase(base)
  return `${root}${rel}`.replace(/([^:]\/)\/+/g, '$1')
}
