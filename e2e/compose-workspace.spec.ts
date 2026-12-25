import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

async function loadFixtureViaInput(page: import('@playwright/test').Page, fileName = 'crop-test.png') {
  const input = page.locator('input[type=file]').first()
  await expect(input).toBeAttached()
  await input.setInputFiles(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', fileName))
}

test.describe('compose workspace', () => {
  test('PDF layout shows font picker, page scope, and free-sheet remap surface', async ({ page }) => {
    await page.goto('/')
    await loadFixtureViaInput(page)
    await expect(page.getByRole('button', { name: '编辑' })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('button', { name: '转换' }).click()
    await page.getByRole('menuitem', { name: '转为PDF' }).click()
    await expect(page.getByRole('button', { name: '导出' })).toBeVisible({ timeout: 15_000 })

    await page.getByText('图文', { exact: true }).click()
    await expect(page.getByText('导出字体')).toBeVisible()
    await expect(page.getByRole('button', { name: '选择字体文件' })).toBeVisible()

    await page.getByRole('button', { name: '滤镜' }).click()
    await expect(page.getByText('当页')).toBeVisible()
    await expect(page.getByText('全部')).toBeVisible()

    await page.getByRole('button', { name: '排版' }).click()
    await page.getByText('自由拼接').click()
    await page.getByRole('button', { name: '向后添加一页' }).click()
    await expect(page.getByLabel('当前页')).toBeVisible()
  })
})
