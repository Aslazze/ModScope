import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const project = fileURLToPath(new URL('../../', import.meta.url))
const python = process.env.MODSCOPE_PYTHON || join(project, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
test.use({ locale: 'fr-FR' })

function fixtures(folder: string) {
  execFileSync(python, ['-m', 'tests.browser_fixtures', folder], { cwd: project })
}

test('imports a directory, explains a simulated removal and exports both formats', async ({ page }, info) => {
  const folder = info.outputPath('mods')
  fixtures(folder)
  const source = join(folder, 'orbit-core.jar')
  const original = await readFile(source)
  const failures: string[] = []
  const external: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('request', request => {
    if (!/^(http:\/\/127\.0\.0\.1:8765\/|blob:)/.test(request.url())) external.push(request.url())
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  const home = await page.goto('/')
  expect(home?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible()
  await expect(page.getByText('En attente d’un import')).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choisir un dossier' }).click()
  await (await chooser).setFiles(folder)
  await expect(page.getByText('Analyse terminée · 8 mods reconnus.')).toBeVisible()
  await expect(page.getByText('7 archives traitées')).toBeVisible()
  await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true })

  await page.getByRole('button', { name: 'Mods', exact: true }).click()
  await page.getByRole('combobox', { name: 'Filtrer par loader' }).selectOption('Forge')
  await expect(page.getByText('2 sur 8 mods')).toBeVisible()
  await page.getByRole('combobox', { name: 'Filtrer par loader' }).selectOption('Fabric')
  await page.getByRole('textbox', { name: 'Rechercher un mod' }).fill('orbit')
  await page.getByRole('button', { name: 'Orbit Core' }).click()
  await expect(page.getByLabel('Mod sélectionné')).toContainText('orbit_api')
  await page.getByRole('button', { name: 'Voir sur le graphe' }).click()
  const graph = page.getByLabel('Graphe des dépendances')
  await expect(graph.locator('.react-flow__node').first()).toBeVisible()
  await graph.locator('.react-flow__node').filter({ hasText: 'Atlas World' }).click()
  await expect(page.getByLabel('Mod sélectionné').getByRole('heading', { name: 'Atlas World' })).toBeVisible()
  await graph.locator('.react-flow__node').filter({ hasText: 'Orbit Core' }).click()
  await graph.getByRole('button', { name: 'Agrandir' }).click()
  await graph.getByRole('button', { name: 'Recentrer' }).click()
  await graph.getByRole('button', { name: 'Voisinage' }).click()
  await expect(graph.getByRole('button', { name: 'Voisinage' })).toHaveAttribute('aria-pressed', 'true')
  await graph.getByRole('button', { name: 'Voisinage' }).click()
  await graph.getByRole('button', { name: 'Facultative' }).click()
  await expect(graph.getByRole('button', { name: 'Facultative' })).toHaveAttribute('aria-pressed', 'false')
  await graph.getByRole('button', { name: 'Facultative' }).click()

  await page.getByRole('button', { name: 'Simuler la suppression' }).click()
  await expect(page.getByRole('heading', { name: /Dépendants directs/ })).toBeVisible()
  await expect(page.getByText('Orbit Core → Atlas World → Trail Maps', { exact: true })).toBeVisible()
  const direct = page.locator('.impact-card').filter({ has: page.getByRole('heading', { name: /Dépendants directs/ }) })
  await direct.getByText('Devient manquante', { exact: true }).click()
  await expect(direct.getByText(/atlas-world.jar!\/fabric.mod.json · depends.orbit_api/)).toBeVisible()
  await expect(page.getByText('Quiet Clouds', { exact: true })).toBeVisible()
  await page.screenshot({ path: info.outputPath('simulation.png'), fullPage: true })

  await page.getByRole('button', { name: 'Voir sur le graphe' }).click()
  await expect(graph.locator('.graph-node.removed')).toContainText('Orbit Core')
  await expect(graph.locator('.graph-node.direct')).toContainText('Atlas World')
  await expect(graph.locator('.graph-node.indirect')).toContainText('Trail Maps')
  await page.screenshot({ path: info.outputPath('graphe.png'), fullPage: true })
  await page.getByRole('button', { name: 'Exporter' }).click()

  const jsonEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Télécharger le JSON' }).click()
  const jsonFile = await jsonEvent
  expect(jsonFile.suggestedFilename()).toBe('modscope-rapport.json')
  const json = JSON.parse(await readFile((await jsonFile.path())!, 'utf8'))
  expect(json.analysis.mods).toHaveLength(8)
  expect(json.impact.indirect).toHaveLength(1)

  const mdEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Télécharger le Markdown' }).click()
  const mdFile = await mdEvent
  expect(mdFile.suggestedFilename()).toBe('modscope-rapport.md')
  expect(await readFile((await mdFile.path())!, 'utf8')).toContain('Dépendants indirects')
  expect(await readFile(source)).toEqual(original)
  expect(external).toEqual([])
  expect(failures).toEqual([])
})

test('supports file selection and narrow-viewport navigation', async ({ page }, info) => {
  const folder = dirname(info.outputPath('mods', 'ignored'))
  fixtures(folder)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choisir des JAR' }).click()
  await (await chooser).setFiles([join(folder, 'orbit-core.jar'), join(folder, 'atlas-world.jar')])
  await expect(page.getByText('Analyse terminée · 2 mods reconnus.')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.screenshot({ path: info.outputPath('mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Mods', exact: true }).click()
  await page.getByRole('button', { name: 'Orbit Core' }).click()
  await page.getByRole('button', { name: 'Simuler la suppression' }).click()
  await expect(page.getByRole('heading', { name: /Dépendants directs/ })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
