export type StampPreset = 'ink' | 'oil' | 'water'

export type StampTipProfile = {
  /** Distance between stamps as a fraction of tip diameter. */
  spacing: number
  /** Soft edge 0–1 (1 = very soft). */
  softness: number
  /** Base opacity 0–1 for each dab. */
  flow: number
  /** Tip scale vs brush width. */
  sizeScale: number
  /** Random offset as fraction of tip radius. */
  scatter: number
  /** Elliptical tip: 1 = round, <1 flatter. */
  aspect: number
  /** Extra dabs per step (watercolor spray). */
  sprays: number
}

export function stampProfile(preset: StampPreset, hardnessPct: number): StampTipProfile {
  const hard = Math.max(0, Math.min(1, hardnessPct / 100))
  if (preset === 'oil') {
    return {
      spacing: 0.28,
      softness: 0.35,
      flow: 0.55,
      sizeScale: 1.15,
      scatter: 0.08,
      aspect: 0.72,
      sprays: 1,
    }
  }
  if (preset === 'water') {
    return {
      spacing: 0.42,
      softness: 0.92,
      flow: 0.16,
      sizeScale: 1.45,
      scatter: 0.55,
      aspect: 1,
      sprays: 3,
    }
  }
  // ink / 毛笔
  return {
    spacing: 0.18,
    softness: 0.78 - hard * 0.25,
    flow: 0.72,
    sizeScale: 1.05,
    scatter: 0.12 + (1 - hard) * 0.1,
    aspect: 0.55 + hard * 0.2,
    sprays: 1,
  }
}

/** Build a reusable soft tip (transparent outside). */
export function createStampTip(
  diameter: number,
  color: string,
  profile: StampTipProfile,
): HTMLCanvasElement {
  const size = Math.max(2, Math.ceil(diameter))
  const tip = document.createElement('canvas')
  tip.width = size
  tip.height = size
  const ctx = tip.getContext('2d')
  if (!ctx) return tip

  const cx = size / 2
  const cy = size / 2
  const rx = (size / 2) * profile.aspect
  const ry = size / 2
  const inner = Math.max(0.05, 1 - profile.softness)

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(rx / ry, 1)
  const grad = ctx.createRadialGradient(0, 0, ry * inner, 0, 0, ry)
  grad.addColorStop(0, color)
  grad.addColorStop(Math.min(0.85, inner + 0.35), color)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, ry, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  return tip
}

/** Local copy so Node unit tests can load this module without extensionless imports. */
export function parseCssRgb(color: string): [number, number, number] {
  const hex = color.trim().match(/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = [...h].map((c) => c + c).join('')
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const rgb = color
    .trim()
    .match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  return [227, 77, 89]
}

export function tipFillColor(rgb: [number, number, number], flow: number, opacityPct: number): string {
  const a = Math.max(0.04, Math.min(1, flow * (opacityPct / 100)))
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`
}
