import { expect, test } from '@playwright/test'
import { createValidation } from '../../src/domain/validation'
import { encodeShare } from '../../src/share/codec'

test('Smartphone: Notiz, Link, Speichern und Schließen bleiben im verkleinerten Viewport erreichbar', async ({ page }) => {
  expect(page.viewportSize()).toEqual({ width: 390, height: 844 })
  await page.goto('./')
  const search = page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })
  await search.fill('Frankreich')
  await search.press('Enter')
  await expect(page.getByRole('heading', { name: 'Frankreich' })).toBeFocused()
  await page.getByRole('button', { name: 'Besuch hinzufügen' }).tap()
  const modalHeading = page.getByRole('heading', { name: 'Neuer Besuch' })
  await expect(modalHeading).toBeFocused()
  await page.getByLabel('Datumsgenauigkeit').selectOption('year')
  await page.getByLabel('Jahr', { exact: true }).fill('2024')
  const note = page.getByRole('textbox', { name: 'Notiz', exact: true })
  await note.tap()
  // Emulate the visible height left by the on-screen keyboard.
  await page.setViewportSize({ width: 390, height: 510 })
  await note.scrollIntoViewIfNeeded()
  await note.fill('Notiz auf dem Smartphone')
  const link = page.getByLabel('Album- oder Seitenlink', { exact: true })
  await link.scrollIntoViewIfNeeded()
  await link.tap()
  await link.fill('https://album.example/fotos')
  await expect(link).toBeInViewport()
  const save = page.getByRole('button', { name: 'Besuch speichern' })
  await save.scrollIntoViewIfNeeded()
  await expect(save).toBeInViewport()
  expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await save.tap()
  const sheet = page.getByRole('complementary', { name: 'Ortsdetail' })
  await expect(sheet.getByText('Notiz auf dem Smartphone')).toBeVisible()
  const close = sheet.getByRole('button', { name: 'Detail schließen' })
  await sheet.evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(close).toBeInViewport({ ratio: 1 })
  expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(44)
  await close.tap()
  await expect(search).toBeFocused()
  await expect(page.getByTestId('world-count')).toHaveText('1 / 195')
})

test('Tablet: Pinch-Zoom und Wechsel zwischen Details und Vorschau im Touch-Sheet', async ({ page, context, baseURL }) => {
  expect(page.viewportSize()).toEqual({ width: 768, height: 1024 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const album = 'https://tablet.example.test/album'
  let opened = 0
  await context.route(album, route => {
    opened++
    return route.fulfill({ contentType: 'text/html', body: '<h1>Testalbum auf dem Tablet</h1>' })
  })
  const address = await encodeShare({
    version: 1, kind: 'visit',
    visit: {
      place: { kind: 'city', countryId: 'DE', name: 'Berlin', point: { lon: 13.41053, lat: 52.52437 } },
      date: { precision: 'day', year: 2024, month: 2, day: 29 }, note: 'Notiz auf dem Tablet', link: album,
    },
  }, new URL(baseURL!), createValidation(new Set(['DE'])))
  await page.goto(address)
  await expect(page.getByRole('heading', { name: 'Berlin' })).toBeFocused()
  await expect(page.getByText('Notiz auf dem Tablet')).toBeVisible()
  const preview = page.getByRole('button', { name: 'Vorschau', exact: true })
  await preview.tap()
  await expect(page.getByRole('button', { name: 'Vorschau von tablet.example.test laden' })).toBeVisible()
  expect(opened).toBe(0)
  await page.getByRole('button', { name: 'Vorschau von tablet.example.test laden' }).tap()
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Testalbum auf dem Tablet' })).toBeVisible()
  await page.getByRole('button', { name: 'Details', exact: true }).tap()
  await expect(page.getByText('Notiz auf dem Tablet')).toBeVisible()

  const svg = page.getByRole('group', { name: 'Weltkarte' })
  const box = (await svg.boundingBox())!
  const centerX = Math.round(box.x + box.width / 2)
  const centerY = Math.round(box.y + box.height / 2)
  const touch = (spread: number) => [{ x: centerX - spread, y: centerY, id: 1 }, { x: centerX + spread, y: centerY, id: 2 }]
  const cdp = await context.newCDPSession(page)
  const camera = page.getByTestId('map-camera')
  const initial = await camera.getAttribute('transform')
  const originalPath = await svg.locator('.country-shape[data-country-id="DE"]').getAttribute('d')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(35) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(55) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(90) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const scaled = Number((await camera.getAttribute('transform'))?.match(/scale\(([^)]+)\)/)?.[1])
  expect(scaled).toBeGreaterThan(Number(initial?.match(/scale\(([^)]+)\)/)?.[1]))
  await expect(svg.locator('.country-shape[data-country-id="DE"]')).toHaveAttribute('d', originalPath!)
  await page.getByRole('button', { name: 'Geteilte Ansicht schließen' }).tap()
  await expect(page).toHaveURL(baseURL!)
  await expect(page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })).toBeFocused()
})
