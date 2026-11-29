import { expect, test } from '@playwright/test'

for (const [locale, expected] of [
  ['en-US', 'en'], ['fr-CA', 'fr'], ['es-MX', 'es'], ['de-AT', 'de'],
  ['pt-BR', 'pt'], ['it-IT', 'it'], ['ru-RU', 'ru'], ['zh-TW', 'zh'],
  ['ja-JP', 'ja'], ['ar-SA', 'ar'], ['nl-NL', 'en'],
]) {
  test(`${locale} loads ${expected}`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ locale, baseURL })
    try {
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('lang', expected)
      await expect(page.locator('html')).toHaveAttribute('dir', expected === 'ar' ? 'rtl' : 'ltr')
      const heading = page.getByRole('heading', { level: 1 })
      if (expected === 'fr') await expect(heading).toHaveText('Tableau de bord')
      else if (expected === 'en') await expect(heading).toHaveText('Dashboard')
      else await expect(heading).not.toHaveText(/^(Dashboard|Tableau de bord)$/)
    } finally {
      await page.context().close()
    }
  })
}
