import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { expect, test } from '@playwright/test'

const harnessPath = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'crop-rotate-matrix-harness.js')
const HARNESS = readFileSync(harnessPath, 'utf8')

type ProbeRow = {
  tag: string
  ok: boolean
  reason?: string
  centered?: boolean
  covers?: boolean
  opaque?: number
}

type MatrixResult = {
  total: number
  passCount: number
  failCount: number
  failures: ProbeRow[]
  passes: string[]
  summary: Record<string, { ok: number; fail: number }>
}

test.describe('crop / rotate matrix (A.1 + A.2)', () => {
  test('size × drag × 4 rotate modes × continuous ops', async ({ page }) => {
    test.setTimeout(180_000)

    await page.goto('/')
    await expect(page.locator('.tt-page')).toBeVisible()

    const result = (await page.evaluate(HARNESS)) as MatrixResult

    // Includes solo/size/drag/chain/shape/flip + regression (integer frame, click
    // nudge, size-mode stage clamp, odd-height frame).
    expect(result.total, 'matrix should run probes').toBeGreaterThan(50)
    expect(
      result.failCount,
      result.failures.length
        ? `failures:\n${result.failures.map((f) => JSON.stringify(f)).join('\n')}`
        : 'unexpected failures',
    ).toBe(0)
    expect(result.passCount).toBe(result.total)
  })
})
