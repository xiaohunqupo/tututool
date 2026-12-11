export type Raster = {
  width: number
  height: number
  data: Uint8ClampedArray
}

function rectSum(integral: Float64Array, width: number, x1: number, y1: number, x2: number, y2: number) {
  const bottomRight = integral[y2 * width + x2] ?? 0
  const top = y1 > 0 ? (integral[(y1 - 1) * width + x2] ?? 0) : 0
  const left = x1 > 0 ? (integral[y2 * width + (x1 - 1)] ?? 0) : 0
  const topLeft = y1 > 0 && x1 > 0 ? (integral[(y1 - 1) * width + (x1 - 1)] ?? 0) : 0
  return bottomRight - top - left + topLeft
}

function oddWindow(width: number, height: number) {
  const short = Math.min(width, height)
  let win = Math.round(short / 16)
  if (win % 2 === 0) win += 1
  if (win < 3) win = 3
  if (win > short) win = short % 2 === 0 ? Math.max(1, short - 1) : short
  return win
}

/** High-contrast photocopy: white paper, dark ink. */
export function scanRaster(input: Raster): Raster {
  const { width, height, data } = input
  const count = width * height
  const gray = new Float32Array(count)
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    gray[i] = (data[p] ?? 0) * 0.299 + (data[p + 1] ?? 0) * 0.587 + (data[p + 2] ?? 0) * 0.114
  }

  const integral = new Float64Array(count)
  const integralSq = new Float64Array(count)
  for (let y = 0; y < height; y++) {
    let row = 0
    let rowSq = 0
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const value = gray[i] ?? 0
      row += value
      rowSq += value * value
      integral[i] = row + (y > 0 ? (integral[i - width] ?? 0) : 0)
      integralSq[i] = rowSq + (y > 0 ? (integralSq[i - width] ?? 0) : 0)
    }
  }

  const win = oddWindow(width, height)
  const radius = (win - 1) >> 1
  const k = 0.2
  const dynamicRange = 128
  const out = new Uint8ClampedArray(count * 4)
  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - radius)
    const y2 = Math.min(height - 1, y + radius)
    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - radius)
      const x2 = Math.min(width - 1, x + radius)
      const area = (x2 - x1 + 1) * (y2 - y1 + 1)
      const sum = rectSum(integral, width, x1, y1, x2, y2)
      const sumSq = rectSum(integralSq, width, x1, y1, x2, y2)
      const mean = sum / area
      const variance = Math.max(0, sumSq / area - mean * mean)
      const std = Math.sqrt(variance)
      // Flat areas follow their tone. High local contrast uses Sauvola so ink stays dark on paper.
      let ink: number
      if (std < 12) {
        ink = mean < 140 ? 0 : 255
      } else {
        const threshold = mean * (1 + k * (std / dynamicRange - 1))
        ink = (gray[y * width + x] ?? 0) > threshold ? 255 : 0
      }
      const offset = (y * width + x) * 4
      out[offset] = ink
      out[offset + 1] = ink
      out[offset + 2] = ink
      out[offset + 3] = 255
    }
  }
  return { width, height, data: out }
}
