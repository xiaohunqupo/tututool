import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const harnessPath = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'image-format-harness.js')
const HARNESS = readFileSync(harnessPath, 'utf8')

type HarnessResult = {
  total: number
  passCount: number
  failCount: number
  skipCount: number
  failures: { tag: string; reason: string }[]
  skipped: { tag: string; reason: string }[]
  passes: string[]
}

const EXPORT_LABELS = ['PNG', 'JPG', 'WebP', 'AVIF', 'GIF', 'APNG', 'BMP', 'TIFF', 'ICO']

async function loadFixtureViaInput(page: import('@playwright/test').Page, fileName = 'crop-test.png') {
  const input = page.locator('input[type=file]').first()
  await expect(input).toBeAttached()
  await input.setInputFiles(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', fileName))
}

test.describe('image open / save formats', () => {
  test('codec registry + encode/decode roundtrip', async ({ page }) => {
    test.setTimeout(120_000)

    await page.goto('/')
    await expect(page.locator('.tt-page')).toBeVisible()

    const result = (await page.evaluate(HARNESS)) as HarnessResult

    expect(result.total, 'harness should run probes').toBeGreaterThan(20)
    expect(
      result.failCount,
      result.failures.length
        ? `failures:\n${result.failures.map((f) => JSON.stringify(f)).join('\n')}`
        : 'unexpected failures',
    ).toBe(0)
    expect(result.passCount).toBe(result.total)

    // AVIF may be skipped on browsers without encode support — not a hard fail.
    for (const row of result.skipped) {
      expect(row.tag.startsWith('roundtrip:AVIF') || row.tag.includes('avif')).toBeTruthy()
    }
  })

  test('workspace open + save menu lists all export formats', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('打开图片开始使用')).toBeVisible()

    await loadFixtureViaInput(page)
    await expect(page.getByRole('button', { name: '编辑' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: '编辑' }).click()
    await expect(page.getByRole('button', { name: '保存' })).toBeVisible()

    await page.getByRole('button', { name: '保存' }).click()
    for (const label of EXPORT_LABELS) {
      const item = page.locator('.t-dropdown__item').filter({ hasText: new RegExp(`^${label}$`) })
      await expect(item).toBeVisible()
      await expect(item.locator('.t-dropdown__item-icon, .t-icon').first()).toBeVisible()
    }
  })

  test('convert menu lists compose and OCR extras', async ({ page }) => {
    await page.goto('/')
    await loadFixtureViaInput(page)
    await expect(page.getByRole('button', { name: '编辑' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: '转换' }).click()
    for (const label of [
      '转为PDF',
      '转为Word',
      '转为PPT',
      '转为Excel',
      '提取纯文字',
      '转换格式',
      '提取卡证',
      '生成扫描件',
    ]) {
      await expect(page.getByRole('menuitem', { name: label })).toBeVisible()
    }
  })

  test('convert dialog lists formats and downloads JPEG', async ({ page }) => {
    await page.goto('/')
    await loadFixtureViaInput(page)
    await expect(page.getByRole('button', { name: '编辑' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: '转换' }).click()
    await page.getByRole('menuitem', { name: '转换格式' }).click()

    // Scope to the convert dialog (a leave-edit dialog may also exist in DOM).
    const dialog = page.locator('.t-dialog').filter({ hasText: '格式转换' })
    await expect(dialog).toBeVisible()

    for (const label of EXPORT_LABELS) {
      await expect(dialog.getByText(label, { exact: true }).first()).toBeVisible()
    }

    await dialog.getByText('JPG', { exact: true }).click()
    await expect(dialog.locator('.quality-label')).toContainText(/质量/)
    await expect(dialog.getByText(/预估体积/)).toContainText(/[KM]|B|计算/, { timeout: 15_000 })

    await dialog.getByText('ICO', { exact: true }).click()
    await expect(dialog.getByText('输出颜色')).toBeVisible()
    await expect(dialog.getByText('输出尺寸')).toBeVisible()
    // Color depth lives in the closed t-select input value, not as text nodes.
    await expect(dialog.getByRole('textbox', { name: '输出颜色' })).toHaveValue(/真色彩/)
    await expect(dialog.getByText(/预估体积/)).toContainText(/[KM]|B|计算/, { timeout: 15_000 })

    await dialog.getByText('JPG', { exact: true }).click()
    const downloadPromise = page.waitForEvent('download')
    await dialog.getByRole('button', { name: '下载' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename().toLowerCase()).toMatch(/\.jpe?g$/)
  })

  test('convert page roundtrip PNG → WebP', async ({ page }) => {
    await page.goto('/#/convert')
    await expect(page.locator('.convert-page')).toBeVisible()

    // t-upload also injects a hidden file input; use the labeled custom picker.
    const fileInput = page.getByLabel('点击选择图片')
    await fileInput.setInputFiles(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'crop-test.png'),
    )

    await expect(page.locator('.convert-page img[alt=preview]')).toBeVisible({ timeout: 15_000 })
    await page.locator('.convert-page').getByText('WebP', { exact: true }).click()

    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: '下载结果' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename().toLowerCase()).toMatch(/\.webp$/)
  })
})
