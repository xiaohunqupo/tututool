import { ConvertActionError } from '@/utils/convertErrors'
import { blobToFlatCanvas, canvasToPngBlob } from '@/utils/flatCanvas'
import { orderQuad, quadSize, type Point } from '@/utils/quad'

type CvMat = { delete: () => void }
type CvPoint = { x: number; y: number }
type CvRect = { size: { width: number; height: number } }
type CvContourList = {
  size: () => number
  get: (index: number) => CvMat
  delete: () => void
}

type CvApi = {
  imread: (el: HTMLElement) => CvMat
  imshow: (el: HTMLElement, mat: CvMat) => void
  Mat: new () => CvMat
  MatVector: new () => CvContourList
  Size: new (width: number, height: number) => unknown
  cvtColor: (src: CvMat, dst: CvMat, code: number) => void
  GaussianBlur: (src: CvMat, dst: CvMat, ksize: unknown, sigma: number) => void
  Canny: (src: CvMat, dst: CvMat, low: number, high: number) => void
  dilate: (src: CvMat, dst: CvMat, kernel: CvMat) => void
  getStructuringElement: (shape: number, ksize: unknown) => CvMat
  findContours: (
    image: CvMat,
    contours: CvContourList,
    hierarchy: CvMat,
    mode: number,
    method: number,
  ) => void
  contourArea: (contour: CvMat) => number
  minAreaRect: (contour: CvMat) => CvRect
  matFromArray: (rows: number, cols: number, type: number, data: number[]) => CvMat
  getPerspectiveTransform: (src: CvMat, dst: CvMat) => CvMat
  warpPerspective: (
    src: CvMat,
    dst: CvMat,
    matrix: CvMat,
    dsize: unknown,
    flags?: number,
    borderMode?: number,
  ) => void
  RotatedRect: { points: (rect: CvRect) => CvPoint[] }
  COLOR_RGBA2GRAY: number
  MORPH_RECT: number
  RETR_LIST: number
  CHAIN_APPROX_SIMPLE: number
  CV_32FC2: number
  INTER_LINEAR: number
  BORDER_REPLICATE: number
}

type CvModule = CvApi & {
  then?: (onFulfilled: (cv: CvApi) => void) => Promise<CvApi>
  onRuntimeInitialized?: () => void
  Mat?: unknown
}

let cvPromise: Promise<CvApi> | null = null

function isPromise(value: unknown): value is Promise<CvApi> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function' &&
    !('Mat' in value)
  )
}

function loadCv() {
  if (!cvPromise) {
    cvPromise = import('@techstark/opencv-js')
      .then((mod) => {
        const loaded = mod as { default?: unknown }
        const cvModule = (loaded.default ?? loaded) as CvModule
        if (isPromise(cvModule)) return cvModule
        if (cvModule.Mat) return cvModule as CvApi
        return new Promise<CvApi>((resolve) => {
          cvModule.onRuntimeInitialized = () => resolve(cvModule)
        })
      })
      .catch((error: unknown) => {
        cvPromise = null
        throw error
      })
  }
  return cvPromise
}

function detectQuad(cv: CvApi, small: HTMLCanvasElement): Point[] | null {
  const src = cv.imread(small)
  const gray = new cv.Mat()
  const blur = new cv.Mat()
  const edges = new cv.Mat()
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  let kernel: CvMat | null = null
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0)
    cv.Canny(blur, edges, 40, 120)
    kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3))
    cv.dilate(edges, edges, kernel)
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)

    const imgArea = small.width * small.height
    let best: { area: number; pts: Point[] } | null = null
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i)
      try {
        const area = cv.contourArea(contour)
        if (area < imgArea * 0.05) continue
        const rect = cv.minAreaRect(contour)
        const rw = rect.size.width
        const rh = rect.size.height
        if (rw < 24 || rh < 24) continue
        const rectArea = rw * rh
        if (rectArea < imgArea * 0.08 || rectArea > imgArea * 0.9) continue
        const ratio = Math.max(rw, rh) / Math.max(1, Math.min(rw, rh))
        if (ratio < 1.25 || ratio > 2.2) continue
        if (area / rectArea < 0.5) continue
        if (best && rectArea <= best.area) continue
        best = {
          area: rectArea,
          pts: cv.RotatedRect.points(rect).map((point) => ({ x: point.x, y: point.y })),
        }
      } finally {
        contour.delete()
      }
    }
    return best?.pts ?? null
  } finally {
    kernel?.delete()
    hierarchy.delete()
    contours.delete()
    edges.delete()
    blur.delete()
    gray.delete()
    src.delete()
  }
}

function warpCard(cv: CvApi, full: HTMLCanvasElement, pts: Point[]) {
  const ordered = orderQuad(pts)
  let { width: outW, height: outH } = quadSize(ordered)
  const longEdge = Math.max(outW, outH)
  if (longEdge > 1600) {
    const scale = 1600 / longEdge
    outW = Math.max(1, Math.round(outW * scale))
    outH = Math.max(1, Math.round(outH * scale))
  }
  if (outW < 40 || outH < 40) throw new ConvertActionError('card-miss')

  const src = cv.imread(full)
  const srcPts = cv.matFromArray(
    4,
    1,
    cv.CV_32FC2,
    ordered.flatMap((point) => [point.x, point.y]),
  )
  const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, outW, 0, outW, outH, 0, outH])
  const matrix = cv.getPerspectiveTransform(srcPts, dstPts)
  const dst = new cv.Mat()
  const out = document.createElement('canvas')
  try {
    cv.warpPerspective(src, dst, matrix, new cv.Size(outW, outH), cv.INTER_LINEAR, cv.BORDER_REPLICATE)
    cv.imshow(out, dst)
    return out
  } finally {
    dst.delete()
    matrix.delete()
    dstPts.delete()
    srcPts.delete()
    src.delete()
  }
}

export async function extractCardBlob(blob: Blob) {
  try {
    const full = await blobToFlatCanvas(blob, 2000)
    const cv = await loadCv()
    const maxEdge = 900
    const scale = Math.min(1, maxEdge / Math.max(full.width, full.height))
    const small = document.createElement('canvas')
    small.width = Math.max(2, Math.round(full.width * scale))
    small.height = Math.max(2, Math.round(full.height * scale))
    const ctx = small.getContext('2d')
    if (!ctx) throw new Error('Canvas 不可用')
    ctx.drawImage(full, 0, 0, small.width, small.height)

    const quad = detectQuad(cv, small)
    if (!quad) throw new ConvertActionError('card-miss')
    const sx = full.width / small.width
    const sy = full.height / small.height
    const warped = warpCard(
      cv,
      full,
      quad.map((point) => ({ x: point.x * sx, y: point.y * sy })),
    )
    return canvasToPngBlob(warped)
  } catch (error) {
    if (error instanceof ConvertActionError) throw error
    console.error(error)
    throw new ConvertActionError('card-failed')
  }
}
