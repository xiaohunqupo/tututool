export type OcrWord = {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
  confidence: number
  /** Optional ink color sampled from the source image (0–255). */
  color?: { r: number; g: number; b: number }
}

function median(values: number[]) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function lineCenter(line: OcrWord[]) {
  let sum = 0
  for (const word of line) sum += (word.y0 + word.y1) / 2
  return sum / line.length
}

function lineHeight(line: OcrWord[]) {
  let sum = 0
  for (const word of line) sum += Math.max(1, word.y1 - word.y0)
  return sum / line.length
}

function clusterLines(words: OcrWord[]) {
  const sorted = [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)
  const lines: OcrWord[][] = []
  for (const word of sorted) {
    const cy = (word.y0 + word.y1) / 2
    const height = Math.max(1, word.y1 - word.y0)
    let host: OcrWord[] | undefined
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]
      const limit = Math.max(lineHeight(line), height) * 0.65
      if (Math.abs(cy - lineCenter(line)) <= limit) {
        host = line
        break
      }
    }
    if (host) host.push(word)
    else lines.push([word])
  }
  for (const line of lines) line.sort((a, b) => a.x0 - b.x0)
  return lines
}

/**
 * Group OCR words into a grid.
 * Prose stays one column; wide gaps become extra columns and align across rows.
 */
export function wordsToTable(words: OcrWord[], minConfidence = 45): string[][] {
  const usable = words.filter((word) => word.text.trim() && word.confidence >= minConfidence)
  if (!usable.length) return []

  const charWidth = median(
    usable.map((word) => {
      const chars = Math.max(1, word.text.trim().length)
      return Math.max(1, (word.x1 - word.x0) / chars)
    }),
  )
  const gapCut = Math.max(18, charWidth * 2.4)
  const lines = clusterLines(usable)

  type Cell = { text: string; x0: number; x1: number }
  const rows: Cell[][] = lines.map((line) => {
    const cells: Cell[] = []
    for (const word of line) {
      const text = word.text.trim()
      const prev = cells[cells.length - 1]
      if (prev && word.x0 - prev.x1 <= gapCut) {
        prev.text = `${prev.text} ${text}`
        prev.x1 = Math.max(prev.x1, word.x1)
      } else {
        cells.push({ text, x0: word.x0, x1: word.x1 })
      }
    }
    return cells
  })

  const multi = rows.filter((row) => row.length > 1).length
  if (multi < Math.max(1, rows.length * 0.3)) {
    return rows
      .map((row) => [row.map((cell) => cell.text).join(' ').trim()])
      .filter((row) => row[0])
  }

  const centers: number[] = []
  for (const row of rows) {
    if (row.length < 2) continue
    for (const cell of row) centers.push((cell.x0 + cell.x1) / 2)
  }
  centers.sort((a, b) => a - b)
  const anchors: number[] = []
  const columnTol = Math.max(24, charWidth * 3)
  for (const x of centers) {
    const last = anchors[anchors.length - 1]
    if (last == null || Math.abs(x - last) > columnTol) anchors.push(x)
    else anchors[anchors.length - 1] = (last + x) / 2
  }
  if (!anchors.length) {
    return rows
      .map((row) => [row.map((cell) => cell.text).join(' ').trim()])
      .filter((row) => row[0])
  }

  return rows
    .map((row) => {
      const cells = anchors.map(() => '')
      for (const cell of row) {
        const mid = (cell.x0 + cell.x1) / 2
        let index = 0
        let best = Number.POSITIVE_INFINITY
        anchors.forEach((anchor, i) => {
          const distance = Math.abs(mid - anchor)
          if (distance < best) {
            best = distance
            index = i
          }
        })
        cells[index] = cells[index] ? `${cells[index]} ${cell.text}` : cell.text
      }
      return cells
    })
    .filter((row) => row.some((cell) => cell.trim()))
}

export function tableToLines(rows: string[][]) {
  return rows
    .map((row) =>
      row
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join('\t'),
    )
    .filter(Boolean)
}

export function padTable(rows: string[][]) {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  return rows.map((row) => {
    const next = row.map((cell) => cell.trim())
    while (next.length < width) next.push('')
    return next
  })
}
