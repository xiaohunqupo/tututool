import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import { parseGIF, decompressFrames } from 'gifuct-js'
import UPNG from 'upng-js'
import {
  bufferHasApngActl,
  bufferIsGif,
  patchApngLoop,
} from './animatedSniff'

export { bufferHasApngActl } from './animatedSniff'

function blobMimeHint(input: Blob | File): string {
  const typed = (input.type || '').toLowerCase()
  if (typed && typed !== 'application/octet-stream') {
    if (typed === 'image/jpg') return 'image/jpeg'
    return typed
  }
  if (input instanceof File) {
    const ext = input.name.split('.').pop()?.toLowerCase()
    if (ext === 'gif') return 'image/gif'
    if (ext === 'apng') return 'image/apng'
    if (ext === 'png') return 'image/png'
  }
  return ''
}

export type AnimatedKind = 'gif' | 'apng'

export type AnimatedFramePixels = {
  /** Full-canvas RGBA for this frame (already composited). */
  rgba: Uint8ClampedArray
  width: number
  height: number
  /** Frame delay in milliseconds. */
  delayMs: number
}

export type DecodedAnimation = {
  kind: AnimatedKind
  /** 0 = infinite loop (GIF NETSCAPE / APNG num_plays). */
  loop: number
  width: number
  height: number
  frames: AnimatedFramePixels[]
}

export type EncodeAnimatedFrame = {
  rgba: Uint8ClampedArray
  width: number
  height: number
  delayMs: number
}

export async function detectAnimatedKind(
  input: Blob | File | ArrayBuffer,
): Promise<AnimatedKind | null> {
  const buffer =
    input instanceof ArrayBuffer ? input : await (input instanceof Blob ? input.arrayBuffer() : null)
  if (!buffer) return null

  const mime = input instanceof Blob ? blobMimeHint(input) : ''

  if (mime === 'image/gif') return 'gif'
  if (mime === 'image/apng') return 'apng'

  if (bufferIsGif(buffer)) return 'gif'
  if (bufferHasApngActl(buffer)) return 'apng'

  // Extension hint for empty/octet-stream types
  if (input instanceof File) {
    const ext = input.name.split('.').pop()?.toLowerCase()
    if (ext === 'gif') return 'gif'
    if (ext === 'apng') return 'apng'
  }
  return null
}

function gifLoopCount(parsed: ReturnType<typeof parseGIF>): number {
  for (const block of parsed.frames) {
    if (!('application' in block)) continue
    const app = (block as { application?: { id?: string; blocks?: number[] | Record<string, number>; codes?: number[] | Record<string, number> } }).application
    if (!app?.id?.startsWith('NETSCAPE')) continue
    // gifuct may expose sub-block bytes on `blocks` (preferred) or `codes`.
    const raw = app.blocks ?? app.codes
    const bytes = Array.isArray(raw)
      ? raw
      : raw
        ? Object.keys(raw)
            .map((k) => Number(k))
            .sort((a, b) => a - b)
            .map((k) => (raw as Record<string, number>)[k]!)
        : []
    // NETSCAPE2.0 sub-block: [0x01, loopLo, loopHi]
    if (bytes.length >= 3 && bytes[0] === 1) {
      return bytes[1]! | (bytes[2]! << 8)
    }
    if (bytes.length >= 2 && bytes[0] !== 1) {
      return bytes[0]! | ((bytes[1] ?? 0) << 8)
    }
  }
  return 0
}

function decodeGifAnimation(buffer: ArrayBuffer): DecodedAnimation {
  const parsed = parseGIF(buffer)
  const frames = decompressFrames(parsed, true)
  const width = parsed.lsd.width
  const height = parsed.lsd.height
  if (!frames.length) throw new Error('GIF 无有效帧')

  const full = new Uint8ClampedArray(width * height * 4)
  const out: AnimatedFramePixels[] = []
  let previous: Uint8ClampedArray | null = null

  for (const frame of frames) {
    const disposal = frame.disposalType
    // Save canvas before applying patch when disposal=3 (restore previous).
    if (disposal === 3) {
      previous = new Uint8ClampedArray(full)
    }

    const { left, top, width: fw, height: fh } = frame.dims
    const patch = frame.patch
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const pi = (y * fw + x) * 4
        const a = patch[pi + 3] ?? 0
        if (a === 0) continue
        const di = ((top + y) * width + (left + x)) * 4
        full[di] = patch[pi]!
        full[di + 1] = patch[pi + 1]!
        full[di + 2] = patch[pi + 2]!
        full[di + 3] = a
      }
    }

    const rgba = new Uint8ClampedArray(full)
    // gifuct-js exposes delay already in milliseconds.
    const delayMs = Math.max(10, frame.delay || 100)
    out.push({ rgba, width, height, delayMs })

    if (disposal === 2) {
      // Restore to background (clear frame rect)
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          const di = ((top + y) * width + (left + x)) * 4
          full[di] = 0
          full[di + 1] = 0
          full[di + 2] = 0
          full[di + 3] = 0
        }
      }
    } else if (disposal === 3 && previous) {
      full.set(previous)
      previous = null
    }
  }

  return {
    kind: 'gif',
    loop: gifLoopCount(parsed),
    width,
    height,
    frames: out,
  }
}

function decodeApngAnimation(buffer: ArrayBuffer): DecodedAnimation {
  const img = UPNG.decode(buffer)
  const width = img.width
  const height = img.height
  const rgbaBuffers = UPNG.toRGBA8(img)
  if (!rgbaBuffers.length) throw new Error('APNG 无有效帧')

  const framesMeta = img.frames || []
  const loop = img.tabs.acTL?.num_plays ?? 0

  const frames: AnimatedFramePixels[] = rgbaBuffers.map((buf, i) => {
    const delayMs = Math.max(10, framesMeta[i]?.delay ?? 100)
    return {
      rgba: new Uint8ClampedArray(buf),
      width,
      height,
      delayMs,
    }
  })

  return { kind: 'apng', loop, width, height, frames }
}

export async function decodeAnimated(input: Blob | File | ArrayBuffer): Promise<DecodedAnimation> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer()
  const kind = await detectAnimatedKind(
    input instanceof ArrayBuffer
      ? new Blob([buffer])
      : input,
  )
  // Fall back to sniffing buffer when mime was misleading (static png labeled wrongly).
  const resolved =
    kind ??
    (bufferHasApngActl(buffer)
      ? 'apng'
      : (() => {
          const b = new Uint8Array(buffer)
          const sig = b.length >= 6
            ? String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!, b[4]!, b[5]!)
            : ''
          return sig === 'GIF87a' || sig === 'GIF89a' ? 'gif' : null
        })())

  if (resolved === 'gif') return decodeGifAnimation(buffer)
  if (resolved === 'apng') return decodeApngAnimation(buffer)
  throw new Error('不是可解析的动画 GIF/APNG')
}

/** True when decode yields more than one frame (or explicitly animated container). */
export async function isAnimatedImage(input: Blob | File): Promise<boolean> {
  const kind = await detectAnimatedKind(input)
  if (!kind) return false
  try {
    const decoded = await decodeAnimated(input)
    return decoded.frames.length > 1 || kind === 'gif' || kind === 'apng'
  } catch {
    return false
  }
}

function rgbaToArrayBuffer(rgba: Uint8ClampedArray): ArrayBuffer {
  const copy = new Uint8Array(rgba.byteLength)
  copy.set(rgba)
  return copy.buffer
}

export function rgbaToPngBlob(rgba: Uint8ClampedArray, width: number, height: number): Blob {
  const buf = UPNG.encode([rgbaToArrayBuffer(rgba)], width, height, 0)
  return new Blob([buf], { type: 'image/png' })
}

export async function framePixelsToPngBlob(frame: EncodeAnimatedFrame | AnimatedFramePixels): Promise<Blob> {
  return rgbaToPngBlob(frame.rgba, frame.width, frame.height)
}

function encodeGifAnimated(frames: EncodeAnimatedFrame[], loop: number): Blob {
  if (!frames.length) throw new Error('无帧可编码')
  const gif = GIFEncoder()
  frames.forEach((frame, i) => {
    const { rgba, width, height, delayMs } = frame
    const palette = quantize(rgba, 256)
    const index = applyPalette(rgba, palette)
    // gifenc expects delay in milliseconds (it converts to centiseconds internally).
    gif.writeFrame(index, width, height, {
      palette,
      delay: Math.max(10, Math.round(delayMs)),
      ...(i === 0 ? { repeat: loop } : {}),
    })
  })
  gif.finish()
  const bytes = gif.bytes()
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'image/gif' })
}

function encodeApngAnimated(frames: EncodeAnimatedFrame[], loop: number): Blob {
  if (!frames.length) throw new Error('无帧可编码')
  const w = frames[0]!.width
  const h = frames[0]!.height
  const imgs = frames.map((f) => {
    if (f.width !== w || f.height !== h) {
      // Resize / pad mismatched frames onto shared canvas
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 不可用')
      const imgData = new ImageData(new Uint8ClampedArray(f.rgba), f.width, f.height)
      const tmp = document.createElement('canvas')
      tmp.width = f.width
      tmp.height = f.height
      const tctx = tmp.getContext('2d')
      if (!tctx) throw new Error('Canvas 不可用')
      tctx.putImageData(imgData, 0, 0)
      ctx.drawImage(tmp, 0, 0)
      return rgbaToArrayBuffer(ctx.getImageData(0, 0, w, h).data)
    }
    return rgbaToArrayBuffer(f.rgba)
  })
  const dels = frames.map((f) => Math.max(10, Math.round(f.delayMs)))
  // UPNG.encode does not expose num_plays; encode then patch acTL if needed.
  let buf = UPNG.encode(imgs, w, h, 0, dels)
  buf = patchApngLoop(buf, loop)
  return new Blob([buf], { type: 'image/apng' })
}

export async function encodeAnimated(
  kind: AnimatedKind,
  frames: EncodeAnimatedFrame[],
  loop = 0,
): Promise<Blob> {
  if (kind === 'gif') return encodeGifAnimated(frames, loop)
  return encodeApngAnimated(frames, loop)
}

export async function canvasToRgbaFrame(
  canvas: HTMLCanvasElement,
  delayMs: number,
): Promise<EncodeAnimatedFrame> {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { rgba: data, width, height, delayMs }
}

export async function blobToRgbaFrame(blob: Blob, delayMs: number): Promise<EncodeAnimatedFrame> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas 不可用')
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvasToRgbaFrame(canvas, delayMs)
}

export function mimeForAnimatedKind(kind: AnimatedKind): string {
  return kind === 'gif' ? 'image/gif' : 'image/apng'
}

export function extForAnimatedKind(kind: AnimatedKind): string {
  return kind === 'gif' ? 'gif' : 'apng'
}
