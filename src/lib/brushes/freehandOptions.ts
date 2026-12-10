export type FreehandPreset = 'pen' | 'pencil' | 'marker'

function pct(n: number) {
  return Math.max(0, Math.min(1, n / 100))
}

export type FreehandStrokeOptions = {
  size: number
  thinning: number
  smoothing: number
  streamline: number
  easing: (t: number) => number
  simulatePressure: boolean
  last: boolean
  start?: { taper: number; cap: boolean }
  end?: { taper: number; cap: boolean }
}

/** Keeps 书写笔 / 铅笔 / 记号笔 visually distinct. */
export function freehandStrokeOptions(
  preset: FreehandPreset,
  width: number,
  hardness: number,
): FreehandStrokeOptions {
  const w = Math.max(1, width)
  const hard = pct(hardness)

  if (preset === 'pencil') {
    // Graphite: thin, nearly constant width, keep hand jitter (not soft-brush swell).
    return {
      size: Math.max(1.1, w * (0.36 + hard * 0.22)),
      thinning: 0.06 + (1 - hard) * 0.14,
      smoothing: 0.1 + hard * 0.1,
      streamline: 0.16 + hard * 0.14,
      easing: (t: number) => t,
      simulatePressure: true,
      last: true,
      start: { taper: Math.max(1, w * 0.15), cap: true },
      end: { taper: Math.max(1, w * 0.25), cap: true },
    }
  }

  if (preset === 'marker') {
    return {
      size: Math.max(2, w * 1.35),
      thinning: 0.12,
      smoothing: 0.55,
      streamline: 0.5,
      easing: (t: number) => t * t,
      simulatePressure: true,
      last: true,
      start: { taper: 0, cap: true },
      end: { taper: 0, cap: true },
    }
  }

  // 书写笔：流畅提按、收笔尖细（更像钢笔/中性笔，不像铅笔）
  return {
    size: Math.max(1.6, w * 1.05),
    thinning: 0.7,
    smoothing: 0.62,
    streamline: 0.58,
    easing: (t: number) => t * (2 - t),
    simulatePressure: true,
    last: true,
    start: { taper: Math.max(2, w * 0.35), cap: true },
    end: { taper: Math.max(4, w * 1.4), cap: true },
  }
}
