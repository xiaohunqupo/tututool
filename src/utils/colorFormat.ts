/** Clamp 0..255 integer → two lowercase hex digits. */
function hex2(n: number) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}

function fromRgb(r: number, g: number, b: number, a = 1): string {
  if (a >= 1 - 1e-6) return `#${hex2(r)}${hex2(g)}${hex2(b)}`
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${hex2(a * 255)}`
}

function parseHex(raw: string): string | null {
  const m = raw.match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i)
  if (!m) return null
  let h = m[1].toLowerCase()
  if (h.length === 3 || h.length === 4) {
    h = [...h].map((c) => c + c).join('')
  }
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  if (h.length === 6) return fromRgb(r, g, b, 1)
  const a = parseInt(h.slice(6, 8), 16) / 255
  return fromRgb(r, g, b, a)
}

function parseCssRgb(raw: string): string | null {
  const m = raw.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i,
  )
  if (!m) return null
  const r = Number(m[1])
  const g = Number(m[2])
  const b = Number(m[3])
  const a = m[4] === undefined ? 1 : Number(m[4])
  if (![r, g, b, a].every(Number.isFinite)) return null
  return fromRgb(r, g, b, a)
}

/**
 * Canonical color string for annotate/UI:
 * - opaque → `#rrggbb`
 * - translucent → `#rrggbbaa`
 * Empty stays empty.
 */
export function normalizeColor(value: string): string {
  const raw = value.trim()
  if (!raw) return ''

  const hex = parseHex(raw)
  if (hex) return hex

  const rgb = parseCssRgb(raw)
  if (rgb) return rgb

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#000000'
      ctx.fillStyle = raw
      const parsed = ctx.fillStyle
      return parseHex(parsed) || parseCssRgb(parsed) || raw.toLowerCase()
    }
  }

  return raw.toLowerCase()
}

/** Opaque `#rrggbb` + 0–100 opacity → `#rrggbb` / `#rrggbbaa`. */
export function colorWithOpacity(color: string, opacityPct: number): string {
  const n = normalizeColor(color) || '#000000'
  const rgb = n.length >= 7 ? n.slice(0, 7) : '#000000'
  const a = Math.max(0, Math.min(100, opacityPct)) / 100
  return fromRgb(
    parseInt(rgb.slice(1, 3), 16),
    parseInt(rgb.slice(3, 5), 16),
    parseInt(rgb.slice(5, 7), 16),
    a,
  )
}

/** Split `#rrggbb[aa]` (or css) into opaque hex + 0–100 opacity. */
export function splitColorOpacity(value: string): { color: string; opacity: number } {
  const n = normalizeColor(value) || '#000000'
  if (n.length === 9) {
    return {
      color: n.slice(0, 7),
      opacity: Math.round((parseInt(n.slice(7, 9), 16) / 255) * 100),
    }
  }
  return { color: n.slice(0, 7), opacity: 100 }
}
