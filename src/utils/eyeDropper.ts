import { normalizeColor } from '@/utils/colorFormat'

type EyeDropperResult = { sRGBHex: string }

type EyeDropperCtor = new () => {
  open: (options?: { signal?: AbortSignal }) => Promise<EyeDropperResult>
}

declare global {
  interface Window {
    EyeDropper?: EyeDropperCtor
  }
}

export function isEyeDropperSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.EyeDropper === 'function'
}

/**
 * Open the OS/browser eyedropper. Resolves to a normalized `#rrggbb[aa]` color,
 * or null when unsupported / cancelled (Esc).
 */
export async function pickScreenColor(signal?: AbortSignal): Promise<string | null> {
  if (!isEyeDropperSupported() || !window.EyeDropper) return null
  try {
    const result = await new window.EyeDropper().open(signal ? { signal } : undefined)
    return normalizeColor(result.sRGBHex)
  } catch {
    return null
  }
}
