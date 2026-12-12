
(async () => {
  const failures = []
  const passes = []
  const skipped = []

  function pass(tag) {
    passes.push(tag)
  }

  function fail(tag, reason) {
    failures.push({ tag, reason: String(reason || 'failed') })
  }

  function skip(tag, reason) {
    skipped.push({ tag, reason: String(reason || 'skipped') })
  }

  const formats = await import('/src/utils/imageFormats.ts')
  const codecs = await import('/src/utils/imageCodecs.ts')

  const {
    EXPORT_FORMAT_OPTIONS,
    OPEN_ACCEPT,
    isExportFormat,
    isOpenableImageFile,
    resolveInputMime,
    formatSupportsQuality,
    mimeFromFileName,
  } = formats
  const { encodeImageSource, decodeImageToCanvas, decodeToDisplayBlob } = codecs

  // --- registry sanity ---
  if (EXPORT_FORMAT_OPTIONS.length >= 9) pass('registry:export-count')
  else fail('registry:export-count', `got ${EXPORT_FORMAT_OPTIONS.length}`)

  const requiredMimes = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/avif',
    'image/gif',
    'image/apng',
    'image/bmp',
    'image/tiff',
    'image/x-icon',
  ]
  for (const mime of requiredMimes) {
    if (isExportFormat(mime)) pass(`registry:has:${mime}`)
    else fail(`registry:has:${mime}`, 'missing')
  }

  if (OPEN_ACCEPT.includes('image/heic') && OPEN_ACCEPT.includes('.tiff')) {
    pass('registry:open-accept')
  } else {
    fail('registry:open-accept', OPEN_ACCEPT)
  }

  if (formatSupportsQuality('image/jpeg') && !formatSupportsQuality('image/png')) {
    pass('registry:quality-flags')
  } else {
    fail('registry:quality-flags', 'jpeg/png quality flags wrong')
  }

  const mimeCases = [
    ['photo.JPG', 'image/jpeg'],
    ['a.tif', 'image/tiff'],
    ['b.HEIC', 'image/heic'],
    ['c.ico', 'image/x-icon'],
    ['d.svg', 'image/svg+xml'],
    ['anim.apng', 'image/apng'],
  ]
  for (const [name, expectMime] of mimeCases) {
    const got = mimeFromFileName(name)
    if (got === expectMime) pass(`mime:${name}`)
    else fail(`mime:${name}`, `got ${got}`)
  }

  const openable = new File([new Uint8Array([1])], 'shot.heic', { type: '' })
  if (isOpenableImageFile(openable)) pass('openable:heic-ext')
  else fail('openable:heic-ext', 'extension not recognized')

  const notImage = new File([new Uint8Array([1])], 'notes.txt', { type: 'text/plain' })
  if (!isOpenableImageFile(notImage)) pass('openable:reject-txt')
  else fail('openable:reject-txt', 'txt should be rejected')

  // --- load source fixture ---
  const res = await fetch('/crop-test.png')
  if (!res.ok) {
    fail('fixture:crop-test.png', `HTTP ${res.status}`)
    return {
      total: passes.length + failures.length + skipped.length,
      passCount: passes.length,
      failCount: failures.length,
      skipCount: skipped.length,
      failures,
      skipped,
      passes,
    }
  }
  const pngBlob = await res.blob()
  const pngFile = new File([pngBlob], 'crop-test.png', { type: 'image/png' })

  if (resolveInputMime(pngFile) === 'image/png') pass('resolve:png')
  else fail('resolve:png', resolveInputMime(pngFile))

  const sourceCanvas = await decodeImageToCanvas(pngFile)
  const srcW = sourceCanvas.width
  const srcH = sourceCanvas.height
  if (srcW > 0 && srcH > 0) pass(`decode:png:${srcW}x${srcH}`)
  else fail('decode:png', 'empty canvas')

  // --- encode each export format, then decode back ---
  for (const opt of EXPORT_FORMAT_OPTIONS) {
    const tag = `roundtrip:${opt.label}`
    try {
      const encoded = await encodeImageSource(sourceCanvas, opt.mime, 0.85)
      if (!encoded || encoded.size < 32) {
        fail(tag, `empty blob size=${encoded?.size}`)
        continue
      }

      // Browsers may omit or normalize type; require non-trivial payload either way.
      const typeOk =
        !encoded.type ||
        encoded.type === opt.mime ||
        (opt.mime === 'image/jpeg' && encoded.type === 'image/jpg') ||
        (opt.mime === 'image/x-icon' &&
          (encoded.type === 'image/x-icon' || encoded.type === 'image/vnd.microsoft.icon'))

      if (!typeOk) {
        // AVIF often unsupported → soft skip
        if (opt.mime === 'image/avif') {
          skip(tag, `browser type=${encoded.type || '(empty)'}`)
          continue
        }
        fail(tag, `mime got ${encoded.type}`)
        continue
      }

      const file = new File([encoded], `out.${opt.ext}`, { type: opt.mime })
      const decoded = await decodeImageToCanvas(file)
      const dw = decoded.width
      const dh = decoded.height

      // ICO embeds one or more icon images (default multi-size); browser decode shows one frame.
      if (opt.mime === 'image/x-icon') {
        if (dw > 0 && dh > 0 && dw === dh && dw <= 256) pass(tag)
        else fail(tag, `ico dims ${dw}x${dh}`)
      } else if (dw === srcW && dh === srcH) {
        pass(tag)
      } else {
        fail(tag, `dims ${dw}x${dh} expected ${srcW}x${srcH}`)
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (opt.mime === 'image/avif' && /不支持|unsupported|encode|AVIF/i.test(msg)) {
        skip(tag, msg)
      } else {
        fail(tag, msg)
      }
    }
  }

  // --- TIFF / BMP / GIF open path via display blob ---
  for (const mime of ['image/bmp', 'image/gif', 'image/tiff']) {
    const tag = `display:${mime}`
    try {
      const blob = await encodeImageSource(sourceCanvas, mime, 0.9)
      const file = new File([blob], `sample.${mime.split('/')[1]}`, { type: mime })
      const display = await decodeToDisplayBlob(file)
      if (display.width === srcW && display.height === srcH && display.blob.size > 0) pass(tag)
      else fail(tag, `${display.width}x${display.height} size=${display.blob.size}`)
    } catch (e) {
      fail(tag, e instanceof Error ? e.message : e)
    }
  }

  // --- SVG open via browser decode ---
  try {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#336699"/></svg>`
    const svgFile = new File([svg], 'swatch.svg', { type: 'image/svg+xml' })
    const canvas = await decodeImageToCanvas(svgFile)
    if (canvas.width >= 64 && canvas.height >= 48) pass('decode:svg')
    else fail('decode:svg', `${canvas.width}x${canvas.height}`)
  } catch (e) {
    fail('decode:svg', e instanceof Error ? e.message : e)
  }

  // --- animated GIF / APNG encode → decode ---
  try {
    const animated = await import('/src/utils/animatedImage.ts')
    const solid = (r, g, b, delayMs) => {
      // UPNG APNG encode/decode is unreliable below ~8×8; use 16×16 for probes.
      const width = 16
      const height = 16
      const rgba = new Uint8ClampedArray(width * height * 4)
      for (let i = 0; i < width * height; i++) {
        const o = i * 4
        rgba[o] = r
        rgba[o + 1] = g
        rgba[o + 2] = b
        rgba[o + 3] = 255
      }
      return { rgba, width, height, delayMs }
    }
    for (const kind of ['gif', 'apng']) {
      const tag = `animated:${kind}`
      try {
        const frames = [solid(255, 0, 0, 120), solid(0, 255, 0, 200)]
        const blob = await animated.encodeAnimated(kind, frames, 2)
        const decoded = await animated.decodeAnimated(blob)
        if (
          decoded.kind === kind &&
          decoded.frames.length === 2 &&
          decoded.loop === 2 &&
          decoded.frames[0].delayMs === 120 &&
          decoded.frames[1].delayMs === 200
        ) {
          pass(tag)
        } else {
          fail(
            tag,
            `kind=${decoded.kind} n=${decoded.frames.length} loop=${decoded.loop} d=${decoded.frames.map((f) => f.delayMs).join(',')}`,
          )
        }
      } catch (e) {
        fail(tag, e instanceof Error ? e.message : e)
      }
    }
  } catch (e) {
    fail('animated:import', e instanceof Error ? e.message : e)
  }

  return {
    total: passes.length + failures.length,
    passCount: passes.length,
    failCount: failures.length,
    skipCount: skipped.length,
    failures,
    skipped,
    passes,
  }
})()
