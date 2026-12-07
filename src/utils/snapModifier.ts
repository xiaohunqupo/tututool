/**
 * Magnetic snap is suppressed while Ctrl (Windows/Linux) or Cmd (macOS) is held.
 * Pass the active pointer / wheel / keyboard event.
 */
export function snapEnabled(e: { ctrlKey?: boolean; metaKey?: boolean }): boolean {
  return !(e.ctrlKey || e.metaKey)
}

type SnapModifierKeys = { ctrlKey: boolean; metaKey: boolean }

/**
 * During a pointer gesture, re-run snap when Ctrl/Cmd is pressed or released
 * without waiting for the next pointermove.
 */
export function watchSnapModifier(
  onChange: (enabled: boolean, keys: SnapModifierKeys) => void,
  initialEnabled = true,
): () => void {
  let last = initialEnabled
  const onKey = (e: KeyboardEvent) => {
    const next = snapEnabled(e)
    if (next === last) return
    last = next
    onChange(next, { ctrlKey: !!e.ctrlKey, metaKey: !!e.metaKey })
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('keyup', onKey, true)
  return () => {
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('keyup', onKey, true)
  }
}

/** Build inclusive mark positions from min → max at a fixed step. */
export function buildMarks(min: number, max: number, step: number): number[] {
  if (!(step > 0) || max < min) return []
  const marks: number[] = []
  // Guard float drift near max (e.g. 0 + 10*10).
  for (let v = min; v <= max + step * 1e-9; v += step) {
    marks.push(Math.round(v * 1e6) / 1e6)
  }
  if (marks.length && marks[marks.length - 1] !== max) {
    const last = marks[marks.length - 1]
    if (Math.abs(last - max) < step * 1e-6) marks[marks.length - 1] = max
    else marks.push(max)
  }
  return marks
}

/**
 * Soft-snap `value` to the nearest mark when within `threshold`.
 * Returns the original rounded integer when outside the band.
 */
export function snapToMarks(value: number, marks: readonly number[], threshold: number): number {
  if (!marks.length || !(threshold >= 0)) return Math.round(value)
  const n = Math.round(value)
  let nearest = marks[0]
  let best = Number.POSITIVE_INFINITY
  for (const mark of marks) {
    const d = Math.abs(n - mark)
    if (d < best) {
      best = d
      nearest = mark
    }
  }
  return best <= threshold ? nearest : n
}
