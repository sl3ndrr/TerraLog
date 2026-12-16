import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SharePayloadV1 } from '../../src/domain/types'
import { createValidation } from '../../src/domain/validation'
import { encodeShare } from '../../src/share/codec'
import { projectWorld } from '../../src/map/camera'

function pauseRequests() {
  let release = () => {}
  const pending = new Promise<void>(resolve => { release = resolve })
  return { pending, release }
}

async function land(page: Page, name: string) {
  const search = page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })
  await search.fill(name)
  await expect(page.getByRole('option').filter({ hasText: name }).first()).toBeVisible()
  await search.press('Enter')
  await expect(page.getByRole('heading', { name, exact: true })).toBeFocused()
}

async function city(page: Page, name: string) {
  await page.getByRole('button', { name: 'Stadtauswahl öffnen' }).click()
  const search = page.getByRole('combobox', { name: 'Stadt suchen' })
  await search.fill(name)
  await expect(page.getByRole('option').filter({ hasText: name }).first()).toBeVisible()
  await search.press('Enter')
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function addVisit(page: Page, note: string, link?: string, day = '29') {
  await page.getByRole('button', { name: 'Besuch hinzufügen' }).click()
  const form = page.getByRole('form', { name: 'Neuer Besuch' })
  await form.getByLabel('Tag', { exact: true }).fill(day)
  await form.getByLabel('Monat', { exact: true }).fill('2')
  await form.getByLabel('Jahr', { exact: true }).fill('2024')
  await form.getByLabel('Notiz', { exact: true }).fill(note)
  if (link) await form.getByLabel('Album- oder Seitenlink').fill(link)
  await form.getByRole('button', { name: 'Besuch speichern' }).click()
  await expect(page.getByRole('listitem').getByText(note, { exact: true })).toBeVisible()
  await expect(page.locator('.editor-panel')).toHaveCount(0)
}

test('löscht die Suche per Tastatur und gibt den Fokus an die Eingabe zurück', async ({ page }) => {
  await page.goto('./')
  const search = page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })
  await search.fill('Japan')
  const clear = page.getByRole('button', { name: 'Suche löschen' })
  const bounds = (await clear.boundingBox())!
  expect(bounds.width).toBeGreaterThanOrEqual(44)
  expect(bounds.height).toBeGreaterThanOrEqual(44)
  await search.press('Tab')
  await expect(clear).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(clear).toHaveCount(0)
  await page.keyboard.type('Japan')
  await expect(page.getByRole('option', { name: 'Japan JP' })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Japan', exact: true })).toBeFocused()
})

test('zeigt im Kartenhover nur besuchte Städte als besucht', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  await land(page, 'Japan')
  await page.getByRole('switch', { name: 'Städte erfassen' }).click()
  await city(page, 'Tokyo')
  const hover = page.locator('.map-hover-pill')
  const tokyo = page.locator('[data-city-id="gn:1850147"] .marker-core')
  await tokyo.hover()
  await expect(hover).toHaveText('Tokyo')

  await addVisit(page, 'Testbesuch ohne Stadtmarkierung')
  await expect(page.getByRole('button', { name: 'Stadt als besucht markieren' })).toBeVisible()
  await tokyo.hover()
  await expect(hover).toContainText('✓ Besucht')

  await page.getByRole('button', { name: '← Japan' }).click()
  await page.getByRole('button', { name: 'Stadtauswahl öffnen' }).click()
  await page.getByRole('button', { name: 'Eigenen Ort anlegen' }).click()
  await page.getByLabel('Ortsname').fill('Testaussichtspunkt')
  await page.getByLabel('Breitengrad').fill('34.985')
  await page.getByLabel('Längengrad').fill('135.759')
  await page.getByRole('button', { name: 'Ort speichern' }).click()
  await page.locator('[data-city-id^="own:"] .marker-core').hover()
  await expect(hover).toHaveText('Testaussichtspunkt')
})

test('markiert Frankreich ohne Datum und behält die Marke beim Neuladen', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.goto('./')
  await land(page, 'Frankreich')
  await page.getByRole('button', { name: 'Land als besucht markieren' }).click()
  await expect(page.getByTestId('world-count')).toHaveText('1 / 195')
  await expect(page.locator('.country-shape[data-country-id="FR"]')).toHaveClass(/is-visited/)
  expect(requests.filter(url => url.includes('/cities/'))).toEqual([])
  expect(requests.every(url => url.startsWith('http://127.0.0.1:4173/TerraLog/'))).toBe(true)
  await page.reload()
  await land(page, 'Frankreich')
  await expect(page.getByRole('button', { name: 'Markierung entfernen' })).toBeVisible()
  const detail = page.getByRole('complementary', { name: 'Ortsdetail' })
  await expect(detail.getByRole('listitem')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })).toBeFocused()
})

test('blendet Japans Stadtmarker aus und wieder ein und bearbeitet einzelne Besuche', async ({ page }) => {
  const packs: string[] = []
  page.on('request', request => { if (request.url().includes('/cities/')) packs.push(new URL(request.url()).pathname) })
  await page.goto('./')
  await land(page, 'Japan')
  const mode = page.getByRole('switch', { name: 'Städte erfassen' })
  await mode.click()
  await expect(mode).toBeChecked()
  expect(packs).toEqual([])
  await city(page, 'Tokyo')
  await addVisit(page, 'Erster Besuch im Februar')
  await addVisit(page, 'Zweiter Besuch im Februar')
  await page.getByRole('button', { name: '← Japan' }).click()
  await expect(page.getByText('2 Stadtbesuche')).toBeVisible()
  await expect(page.getByTestId('world-count')).toHaveText('1 / 195')
  const marker = page.locator('.city-marker[data-city-id="gn:1850147"]')
  await expect(marker).toHaveCount(1)
  await mode.click()
  await expect(mode).not.toBeChecked()
  await expect(marker).toHaveCount(0)
  await expect(page.getByText('2 Stadtbesuche')).toBeVisible()
  await expect(page.getByTestId('world-count')).toHaveText('1 / 195')
  await mode.click()
  await expect(mode).toBeChecked()
  await expect(marker).toHaveCount(1)
  await page.getByRole('complementary', { name: 'Ortsdetail' }).getByRole('button', { name: /Tokyo/ }).click()
  const first = page.getByRole('listitem').filter({ hasText: 'Erster Besuch im Februar' })
  await first.getByRole('button', { name: 'Bearbeiten' }).click()
  await page.getByLabel('Notiz', { exact: true }).fill('Bearbeiteter Besuch')
  await page.getByRole('button', { name: 'Besuch speichern' }).click()
  await expect(page.locator('.editor-panel')).toHaveCount(0)
  const edited = page.getByRole('listitem').filter({ hasText: 'Bearbeiteter Besuch' })
  await edited.getByRole('button', { name: 'Löschen', exact: true }).click()
  await edited.getByRole('button', { name: 'Besuch löschen' }).click()
  await expect(edited).toHaveCount(0)
  await expect(page.getByText('Zweiter Besuch im Februar', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← Japan' }).click()
  await page.getByRole('button', { name: 'Stadtauswahl öffnen' }).click()
  await page.getByRole('button', { name: 'Eigenen Ort anlegen' }).click()
  await page.getByLabel('Ortsname').fill('Mein Aussichtspunkt')
  await page.getByRole('button', { name: 'Auf Karte wählen' }).click()
  await page.getByRole('group', { name: 'Weltkarte' }).click()
  await expect(page.getByLabel('Breitengrad')).not.toHaveValue('')
  await expect(page.getByLabel('Längengrad')).not.toHaveValue('')
  await page.getByLabel('Breitengrad').fill('35.689512')
  await page.getByLabel('Längengrad').fill('139.691712')
  await page.getByRole('button', { name: 'Ort speichern' }).click()
  await expect(page.getByRole('heading', { name: 'Mein Aussichtspunkt' })).toBeVisible()
  await expect(page.getByText('Unbesucht', { exact: true })).toBeVisible()
  expect(packs).toEqual(['/TerraLog/data/v1/cities/JP.json'])
})

test('erhält den Entwurf bei einer parallelen Änderung in einem zweiten Tab', async ({ page, context }) => {
  await page.goto('./')
  await land(page, 'Deutschland')
  await addVisit(page, 'Originalnotiz')
  await page.getByRole('button', { name: 'Bearbeiten' }).click()
  await page.getByLabel('Notiz', { exact: true }).fill('Mein offener Entwurf')
  const other = await context.newPage()
  await other.goto('./')
  await land(other, 'Deutschland')
  await other.getByRole('button', { name: 'Bearbeiten' }).click()
  await other.getByLabel('Notiz', { exact: true }).fill('Änderung aus Tab zwei')
  await other.getByRole('button', { name: 'Besuch speichern' }).click()
  await expect(other.getByRole('listitem').getByText('Änderung aus Tab zwei')).toBeVisible()
  await page.bringToFront()
  await page.getByRole('button', { name: 'Besuch speichern' }).click()
  await expect(page.getByRole('alert')).toContainText('in einem anderen Tab geändert')
  await expect(page.getByLabel('Notiz', { exact: true })).toHaveValue('Mein offener Entwurf')
  await expect(page.getByText('Änderung aus Tab zwei', { exact: true })).toBeVisible()
})

test('erlaubt die Ortssuche, während das Reisebuch lädt, und aktiviert danach Schreibaktionen', async ({ page }) => {
  await page.addInitScript(() => {
    let resume = () => {}
    const journalReady = new Promise<void>(resolve => { resume = resolve })
    window.addEventListener('terralog:release-journal', resume, { once: true })

    const register = EventTarget.prototype.addEventListener
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (!(this instanceof IDBOpenDBRequest) || type !== 'success' || !listener) {
        register.call(this, type, listener, options)
        return
      }
      register.call(this, type, event => {
        void journalReady.then(() => {
          if (typeof listener === 'function') listener.call(this, event)
          else listener.handleEvent(event)
        })
      }, options)
    }
  })
  await page.goto('./')
  await land(page, 'Japan')
  const cityMode = page.getByRole('switch', { name: 'Städte erfassen' })
  await expect(cityMode).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Land als besucht markieren' })).toBeDisabled()
  await page.getByRole('button', { name: 'Backup', exact: true }).click()
  const file = page.getByLabel('JSON-Backup auswählen')
  await expect(file).toBeDisabled()
  await page.evaluate(() => { window.dispatchEvent(new Event('terralog:release-journal')) })
  await expect(file).toBeEnabled()
  await page.getByRole('button', { name: 'Dialog schließen' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await cityMode.click()
  await expect(cityMode).toBeChecked()
})

test('hält den Dialog beim Ausblenden modal und gibt den Fokus an Backup zurück', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Backup', exact: true })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Datensicherung' })
  const close = dialog.getByRole('button', { name: 'Dialog schließen' })
  const file = dialog.getByLabel('JSON-Backup auswählen')
  await expect(file).toBeEnabled()
  await file.press('Tab')
  await expect(close).toBeFocused()
  await close.press('Shift+Tab')
  await expect(file).toBeFocused()
  const openDuringExit = await dialog.evaluate(element => new Promise<boolean>(resolve => {
    const observer = new MutationObserver(() => {
      if (element.getAttribute('data-state') !== 'closing') return
      observer.disconnect()
      resolve(element.matches(':modal'))
    })
    observer.observe(element, { attributeFilter: ['data-state'] })
    element.querySelector('button')!.click()
  }))
  expect(openDuringExit).toBe(true)
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('fragt vor einem Wechsel zwischen zwei Besuchseditoren nach', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  await land(page, 'Deutschland')
  await addVisit(page, 'Vorhandener Besuch')
  await page.getByRole('button', { name: 'Besuch hinzufügen' }).click()
  const form = page.getByRole('form', { name: 'Neuer Besuch' })
  await form.getByLabel('Notiz').fill('Neuer Entwurf')
  const edit = page.getByRole('listitem').getByRole('button', { name: 'Bearbeiten' })
  await edit.click()
  const dialog = page.getByRole('dialog', { name: 'Besuchsentwurf verwerfen?' })
  await dialog.getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(form.getByLabel('Notiz')).toHaveValue('Neuer Entwurf')
  await edit.click()
  await dialog.getByRole('button', { name: 'Entwurf verwerfen' }).click()
  await expect(page.getByRole('form', { name: 'Besuch bearbeiten' }).getByLabel('Notiz')).toHaveValue('Vorhandener Besuch')
})

test('zeigt den Fokus für einen Kleinstaat und unterscheidet System- und manuelles Theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('./')
  await land(page, 'Vatikanstadt')
  await expect(page.locator('[data-country-point="VA"]')).toHaveClass(/is-selected/)
  await expect(page.getByTestId('map-camera')).not.toHaveAttribute('transform', /scale\(1\)$/)
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  const theme = page.getByRole('switch', { name: 'Dunkelmodus' })
  await expect(theme).toHaveAttribute('aria-checked', 'true')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(theme).toHaveAttribute('aria-checked', 'true')
  await theme.press('Space')
  await expect(theme).toBeFocused()
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
  await page.reload()
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('button', { name: 'Systemfarbschema verwenden' }).click()
  await expect(theme).toBeFocused()
  await expect(theme).toHaveAttribute('aria-checked', 'true')
})

test('wendet das gespeicherte Theme vor React an und startet Suche und Backup ohne Kartengeometrie', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto('./')
  const theme = page.getByRole('switch', { name: 'Dunkelmodus' })
  await theme.press('Enter')
  await expect(theme).toHaveAttribute('aria-checked', 'true')

  const script = pauseRequests()
  const geometry = pauseRequests()
  await page.route('**/assets/*.js', async route => { await script.pending; await route.continue() })
  await page.route('**/world.topo.json', async route => { await geometry.pending; await route.continue() })
  try {
    await page.reload({ waitUntil: 'commit' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
    await expect(page.locator('#root')).toBeEmpty()
    script.release()
    await land(page, 'Frankreich')
    await expect(page.getByText('Weltkarte wird geladen …')).toBeVisible()
    await page.getByRole('button', { name: 'Backup', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Backup exportieren' })).toBeEnabled()
  } finally {
    script.release()
    geometry.release()
  }
  await page.getByRole('button', { name: 'Dialog schließen' }).click()
  await expect(page.getByRole('group', { name: 'Weltkarte' })).toBeVisible()
})

test('fällt bei gesperrtem localStorage auf das Systemtheme zurück und schaltet in der Sitzung um', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => { throw new DOMException('Storage disabled', 'SecurityError') },
    })
  })
  await page.goto('./')
  const theme = page.getByRole('switch', { name: 'Dunkelmodus' })
  await expect(theme).toHaveAttribute('aria-checked', 'true')
  await theme.click()
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await page.reload()
  await expect(theme).toHaveAttribute('aria-checked', 'true')
})

test('migriert ein altes IndexedDB-Theme und erhält die gespeicherte Reise beim Weiterschreiben', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('./')
  await page.getByRole('button', { name: 'Backup', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Backup exportieren' })).toBeEnabled()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('TerraLog:journal', 1)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction('snapshots', 'readwrite')
      transaction.objectStore('snapshots').put({
        revision: 7,
        state: {
          version: 1, theme: 'dark', countries: [], cities: [],
          visits: [{
            id: '00000000-0000-4000-8000-000000000001',
            target: { kind: 'country', countryId: 'JP' },
            date: { precision: 'month', year: 2023, month: 4 },
            note: 'Kirschblüte im April',
            link: null,
          }],
        },
      }, 'current')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    db.close()
    localStorage.removeItem('TerraLog:theme')
  })
  await page.reload()
  const theme = page.getByRole('switch', { name: 'Dunkelmodus' })
  await expect(theme).toHaveAttribute('aria-checked', 'true')
  await theme.click()
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await land(page, 'Japan')
  await expect(page.getByText('Kirschblüte im April', { exact: true })).toBeVisible()
  await land(page, 'Frankreich')
  await page.getByRole('button', { name: 'Land als besucht markieren' }).click()
  await expect(page.getByTestId('world-count')).toHaveText('2 / 195')
  expect(await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('TerraLog:journal', 1)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      return await new Promise<number>((resolve, reject) => {
        const read = db.transaction('snapshots').objectStore('snapshots').get('current')
        read.onsuccess = () => resolve(read.result.revision)
        read.onerror = () => reject(read.error)
      })
    } finally { db.close() }
  })).toBe(8)
  await page.reload()
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await land(page, 'Japan')
  await expect(page.getByText('Kirschblüte im April', { exact: true })).toBeVisible()
})

test('erreicht und öffnet einen Kartenort mit der Tastatur', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  const map = page.getByRole('group', { name: 'Weltkarte' })
  await expect(map.locator('[data-map-place]').first()).toBeAttached()
  await map.press('Enter')
  const first = await map.locator(':focus').getAttribute('aria-label')
  await page.keyboard.press('ArrowDown')
  const next = await map.locator(':focus').getAttribute('aria-label')
  expect(next).toBeTruthy()
  expect(next).not.toBe(first)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: next!, exact: true })).toBeFocused()
})

test('öffnet dasselbe Landesdetail mit Maus, Suche und Touch und transformiert die Karte beim Zoom', async ({ page, browser }) => {
  const brazil = (view: Page) => view.locator('.country-shape[data-country-id="BR"]')
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await page.goto('./')
  await expect(brazil(page)).toBeVisible()
  const before = await brazil(page).getAttribute('d')
  const baseline = requests.length
  await page.getByRole('button', { name: 'Vergrößern' }).click()
  await expect(page.getByTestId('map-camera')).toHaveAttribute('transform', /scale\(1\.65\)/)
  expect(await brazil(page).getAttribute('d')).toBe(before)
  expect(requests.length).toBe(baseline)
  await page.getByRole('button', { name: 'Weltansicht' }).click()
  await expect(page.getByTestId('map-camera')).toHaveAttribute('transform', /scale\(1\)$/)
  const map = (await page.getByRole('group', { name: 'Weltkarte' }).boundingBox())!
  const paris = projectWorld(map)([2.3522, 48.8566])!
  await page.mouse.click(map.x + paris[0], map.y + paris[1])
  await expect(page.getByRole('heading', { name: 'Frankreich', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Detail schließen' }).click()
  await expect(page.locator('.detail-pane')).toHaveCount(0)
  await page.getByRole('button', { name: 'Weltansicht' }).click()
  await expect(page.getByTestId('map-camera')).toHaveAttribute('transform', /scale\(1\)$/)
  await brazil(page).click()
  await expect(page.getByRole('heading', { name: 'Brasilien' })).toBeVisible()
  await page.getByRole('button', { name: 'Detail schließen' }).click()
  await land(page, 'Brasilien')
  const touch = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true })
  try {
    const tablet = await touch.newPage()
    await tablet.goto(page.url())
    await brazil(tablet).tap()
    await expect(tablet.getByRole('heading', { name: 'Brasilien' })).toBeVisible()
  } finally {
    await touch.close()
  }
})

async function exportBackup(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backup exportieren' }).click()
  const result = await download
  const path = await result.path()
  return { name: result.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(path!) }
}

async function selectBackup(page: Page, backup: Awaited<ReturnType<typeof exportBackup>>) {
  const input = page.getByRole('dialog', { name: 'Datensicherung' }).getByLabel('JSON-Backup auswählen')
  // setInputFiles can dispatch change even while the journal is loading and the input is disabled.
  await expect(input).toBeEnabled()
  await input.setInputFiles(backup)
}

test('stellt ein vollständiges Backup in einem leeren Profil wieder her', async ({ page, browser }) => {
  await page.goto('./')
  await land(page, 'Japan')
  const mode = page.getByRole('switch', { name: 'Städte erfassen' })
  await mode.click()
  await expect(mode).toBeChecked()
  await page.getByRole('button', { name: 'Stadtauswahl öffnen' }).click()
  await page.getByRole('button', { name: 'Eigenen Ort anlegen' }).click()
  await page.getByLabel('Ortsname').fill('Waldhütte')
  await page.getByLabel('Breitengrad').fill('35.7')
  await page.getByLabel('Längengrad').fill('139.8')
  await page.getByRole('button', { name: 'Ort speichern' }).click()
  await addVisit(page, 'Ein Besuch für die Wiederherstellung')
  await page.getByRole('button', { name: '← Japan' }).click()
  await mode.click()
  await expect(mode).not.toBeChecked()
  await page.emulateMedia({ colorScheme: 'light' })
  const theme = page.getByRole('switch', { name: 'Dunkelmodus' })
  await expect(theme).toHaveAttribute('aria-checked', 'false')
  await theme.click()
  await expect(theme).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Backup', exact: true }).click()
  const exported = await exportBackup(page)
  expect(exported.name).toMatch(/^terralog-backup-\d{4}-\d{2}-\d{2}\.json$/)

  const restoredContext = await browser.newContext({ colorScheme: 'light' })
  try {
    const restored = await restoredContext.newPage()
    await restored.goto(page.url())
    await expect(restored.getByTestId('world-count')).toHaveText('0 / 195')
    await restored.getByRole('button', { name: 'Backup', exact: true }).click()
    await selectBackup(restored, exported)
    await expect(restored.getByRole('table', { name: 'Importvorschau' })).toBeVisible()
    await restored.getByRole('button', { name: 'Import abbrechen' }).click()
    const unchanged = JSON.parse((await exportBackup(restored)).buffer.toString())
    expect(unchanged.state.visits).toEqual([])
    await selectBackup(restored, exported)
    await restored.getByRole('radio', { name: 'Überschreiben' }).check()
    const overwrite = restored.getByRole('button', { name: 'Jetzt überschreiben' })
    await expect(overwrite).toBeDisabled()
    await restored.getByRole('checkbox', { name: 'Vorhandenes Reisebuch durch die Datei ersetzen' }).check()
    await overwrite.click()
    await expect(restored.getByText('Datensicherung übernommen.')).toBeVisible()
    for (let i = 0; i < 2; i++) {
      await selectBackup(restored, exported)
      await restored.getByRole('button', { name: 'Zusammenführen', exact: true }).click()
      await expect(restored.getByText('Datensicherung übernommen.')).toBeVisible()
    }
    const roundtrip = JSON.parse((await exportBackup(restored)).buffer.toString())
    expect(roundtrip.state).toEqual(JSON.parse(exported.buffer.toString()).state)
    await restored.getByRole('button', { name: 'Dialog schließen' }).click()
    await expect(restored.getByRole('dialog')).toHaveCount(0)
    const restoredTheme = restored.getByRole('switch', { name: 'Dunkelmodus' })
    await expect(restoredTheme).toHaveAttribute('aria-checked', 'true')
    await expect(restored.locator('html')).toHaveAttribute('data-theme', 'dark')
    await restoredTheme.click()
    await restored.getByRole('button', { name: 'Backup', exact: true }).click()
    await selectBackup(restored, exported)
    await restored.getByRole('button', { name: 'Zusammenführen', exact: true }).click()
    await expect(restored.getByText('Datensicherung übernommen.')).toBeVisible()
    await restored.getByRole('button', { name: 'Dialog schließen' }).click()
    await expect(restored.getByRole('dialog')).toHaveCount(0)
    await expect(restoredTheme).toHaveAttribute('aria-checked', 'false')
    await land(restored, 'Japan')
    await expect(restored.getByRole('switch', { name: 'Städte erfassen' })).not.toBeChecked()
    await expect(restored.locator('.city-marker')).toHaveCount(0)
    await expect(restored.getByText('1 Stadtbesuch')).toBeVisible()
    await expect(restored.getByTestId('world-count')).toHaveText('1 / 195')
    await restored.getByRole('switch', { name: 'Städte erfassen' }).click()
    await restored.getByRole('complementary', { name: 'Ortsdetail' }).getByRole('button', { name: /Waldhütte/ }).click()
    await expect(restored.getByText('Ein Besuch für die Wiederherstellung')).toBeVisible()
  } finally { await restoredContext.close() }
})

test('öffnet einen geteilten Stadtbesuch in einem zweiten Profil samt Direktlink für Google Fotos', async ({ page, browser }) => {
  const album = 'https://photos.app.goo.gl/terralog-test'
  await page.goto('./')
  await land(page, 'Japan')
  await page.getByRole('switch', { name: 'Städte erfassen' }).click()
  await city(page, 'Tokyo')
  await addVisit(page, 'Frühling in Tokyo 🌸\nAm Fluss', album)
  await page.getByRole('button', { name: 'Besuch teilen' }).click()
  const url = await page.getByRole('link', { name: 'Geteilte Ansicht' }).getAttribute('href')
  expect(url).toMatch(/\/TerraLog\/#share=1\./)

  const second = await browser.newContext()
  try {
    let provider = 0
    let referrer: string | undefined
    await second.route(album, async route => {
      provider++
      referrer = route.request().headers().referer
      await route.fulfill({ body: '<h1>Kontrolliertes Album</h1>', contentType: 'text/html' })
    })
    const guest = await second.newPage()
    const requests: string[] = []
    guest.on('request', request => requests.push(request.url()))
    await guest.goto(url!)
    await guest.reload()
    await expect(guest.getByRole('heading', { name: 'Tokyo' })).toBeVisible()
    await expect(guest.getByRole('img', { name: 'Tokyo' })).toBeVisible()
    await expect(guest.getByText('29.02.2024')).toBeVisible()
    await expect(guest.locator('.shared-note .visit-note')).toHaveText('Frühling in Tokyo 🌸 Am Fluss')
    await expect(guest.getByText('Vorschau durch Anbieter blockiert')).toBeVisible()
    await expect(guest.locator('iframe')).toHaveCount(0)
    expect(provider).toBe(0)
    expect(requests.every(address => address.startsWith('http://127.0.0.1:4173/TerraLog/') && !address.includes('/cities/'))).toBe(true)
    const databases = await guest.evaluate(async () => typeof indexedDB.databases === 'function'
      ? (await indexedDB.databases()).map(db => db.name) : [])
    expect(databases).not.toContain('TerraLog:journal')
    const direct = guest.getByRole('link', { name: 'Direkt in neuem Tab öffnen' })
    await expect(direct).toHaveAttribute('href', album)
    const popup = second.waitForEvent('page')
    await direct.click()
    const opened = await popup
    await expect(opened).toHaveURL(album)
    await expect(opened.getByRole('heading', { name: 'Kontrolliertes Album' })).toBeVisible()
    expect(await opened.evaluate(() => window.opener)).toBeNull()
    expect(provider).toBe(1)
    expect(referrer).toBeUndefined()
  } finally { await second.close() }
})

test('stellt nach der geteilten Ansicht Auswahl, Kamera und Fokus wieder her und folgt der Browserhistorie', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  const journal = page.url()
  await land(page, 'Deutschland')
  await addVisit(page, 'Die Notiz bleibt im Reisebuch')
  const opener = page.getByRole('button', { name: 'Besuch teilen' })
  const transform = await page.getByTestId('map-camera').getAttribute('transform')
  await opener.click()
  await page.getByRole('checkbox', { name: 'Notiz einbeziehen' }).uncheck()
  await page.getByRole('link', { name: 'Geteilte Ansicht' }).click()
  const shared = page.url()
  expect(shared).toContain('#share=1.')
  await expect(page.getByRole('heading', { name: 'Deutschland' })).toBeVisible()
  await expect(page.getByText('Die Notiz bleibt im Reisebuch')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(journal)
  await expect(opener).toBeFocused()
  await expect(page.getByTestId('map-camera')).toHaveAttribute('transform', transform!)
  await expect(page.getByText('Die Notiz bleibt im Reisebuch')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(shared)
  await expect(page.getByText('Geteilte Ansicht')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(journal)
  await expect(opener).toBeVisible()
})

test('teilt ein Land ohne Besuche und wechselt zwischen drei Highlight-Orten bei gesperrtem Speicher', async ({ page, browser }) => {
  await page.goto('./')
  await land(page, 'Japan')
  await page.getByRole('button', { name: 'Landes-Highlight teilen' }).click()
  const emptyUrl = await page.getByRole('link', { name: 'Geteilte Ansicht' }).getAttribute('href')
  await page.getByRole('button', { name: 'Dialog schließen' }).click()
  await page.getByRole('switch', { name: 'Städte erfassen' }).click()
  await page.getByRole('button', { name: 'Stadtauswahl öffnen' }).click()
  await page.getByRole('button', { name: 'Eigenen Ort anlegen' }).click()
  await page.getByLabel('Ortsname').fill('Geheime Hütte')
  await page.getByLabel('Breitengrad').fill('34.66')
  await page.getByLabel('Längengrad').fill('135.35')
  await page.getByRole('button', { name: 'Ort speichern' }).click()
  await addVisit(page, 'Hütte im Regen', undefined, '26')
  await addVisit(page, 'Hütte in der Sonne', undefined, '27')
  await page.getByRole('button', { name: '← Japan' }).click()
  await addVisit(page, 'Landesnotiz', undefined, '28')
  await page.getByRole('button', { name: 'Landes-Highlight teilen' }).click()
  const dialog = page.getByRole('dialog', { name: 'Landes-Highlight teilen' })
  for (const name of ['Japan · 28.02.2024', 'Geheime Hütte · 27.02.2024', 'Geheime Hütte · 26.02.2024']) {
    await dialog.getByRole('checkbox', { name, exact: true }).check()
  }
  const highlightUrl = await dialog.getByRole('link', { name: 'Geteilte Ansicht' }).getAttribute('href')
  const guest = await browser.newContext()
  try {
    await guest.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Test blockiert IndexedDB', 'SecurityError') } })
    })
    const recipient = await guest.newPage()
    const requests: string[] = []
    recipient.on('request', request => requests.push(request.url()))
    await recipient.goto(emptyUrl!)
    await expect(recipient.getByRole('heading', { name: 'Japan', exact: true })).toBeVisible()
    await expect(recipient.getByLabel('Geteilter Ort')).toHaveCount(0)
    await recipient.goto(highlightUrl!)
    await expect(recipient.getByRole('img', { name: 'Japan', exact: true })).toBeVisible()
    const selection = recipient.getByLabel('Geteilter Ort')
    await selection.selectOption('0')
    await expect(recipient.getByText('Landesnotiz')).toBeVisible()
    await selection.selectOption('1')
    await expect(recipient.getByRole('img', { name: 'Geheime Hütte' })).toBeVisible()
    await expect(recipient.getByText('Hütte in der Sonne')).toBeVisible()
    await selection.selectOption('2')
    await expect(recipient.getByText('Hütte im Regen')).toBeVisible()
    expect(requests.filter(address => address.includes('/cities/'))).toEqual([])
  } finally { await guest.close() }
})

const sampleCountry = { kind: 'country' as const, countryId: 'DE', name: 'Deutschland', point: { lon: 10, lat: 51 } }
const shareValidation = createValidation(new Set(['DE']))
function highlighted(links: string[]): SharePayloadV1 {
  return {
    version: 1, kind: 'country-highlight', country: sampleCountry,
    visits: links.map((link, index) => ({
      place: sampleCountry, date: { precision: 'year', year: 2024 - index }, note: 'Besuch ' + (index + 1), link,
    })),
  }
}

test('lädt eine externe Vorschau erst nach Aktivierung und behält bei XFO und CSP den Direktlink', async ({ page, context, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const root = 'https://albums.example.test/'
  const opened: string[] = []
  await context.route(root + '**', async route => {
    const path = new URL(route.request().url()).pathname
    opened.push(path)
    const headers: Record<string, string> = path === '/xfo' ? { 'X-Frame-Options': 'DENY' }
      : path === '/csp' ? { 'Content-Security-Policy': "frame-ancestors 'none'" } : {}
    await route.fulfill({ contentType: 'text/html', headers, body: '<h1>Kontrollierte Vorschau ' + path + '</h1>' })
  })
  await page.goto(await encodeShare(highlighted(['embed', 'xfo', 'csp'].map(name => root + name)), new URL(baseURL!), shareValidation))
  const selection = page.getByLabel('Geteilter Ort')
  const frame = page.locator('iframe[title="Vorschau von albums.example.test"]')
  const load = page.getByRole('button', { name: 'Vorschau von albums.example.test laden' })
  await selection.selectOption('0')
  await expect(load).toBeVisible()
  const mapBounds = (await page.getByRole('group', { name: 'Weltkarte' }).boundingBox())!
  const previewBounds = (await page.getByRole('complementary', { name: 'Externe Vorschau' }).boundingBox())!
  await expect(page.getByText('Besuch 1')).toBeVisible()
  expect(previewBounds.x).toBeGreaterThanOrEqual(mapBounds.x + mapBounds.width - 1)
  await expect(frame).toHaveCount(0)
  expect(opened).toEqual([])
  await load.press('Enter')
  await expect(page.getByRole('heading', { name: 'Linkvorschau' })).toBeFocused()
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Kontrollierte Vorschau /embed' })).toBeVisible()
  await expect(page.getByText('Wenn der Inhalt fehlt, kannst du den Direktlink verwenden.')).toBeVisible({ timeout: 10_000 })
  await selection.selectOption('1')
  await expect(frame).toHaveCount(0)
  await expect(page.getByText('Besuch 2')).toBeVisible()
  for (const [index, path] of [['1', '/xfo'], ['2', '/csp']]) {
    await selection.selectOption(index)
    await load.click()
    await expect.poll(() => opened.includes(path)).toBe(true)
    await expect(frame).toHaveAttribute('src', root + path.slice(1))
    const direct = page.getByRole('link', { name: 'Direkt in neuem Tab öffnen' })
    await expect(direct).toHaveAttribute('href', root + path.slice(1))
    await page.getByRole('button', { name: 'Vorschau fehlt?' }).press('Enter')
    await expect(frame).toHaveCount(0)
    await expect(direct).toBeFocused()
    const popup = context.waitForEvent('page')
    await direct.click()
    const openedTab = await popup
    await expect(openedTab.getByRole('heading', { name: 'Kontrollierte Vorschau ' + path })).toBeVisible()
    await openedTab.close()
  }
})

test('behandelt Google-Fotos-Varianten ohne Anbieterabruf und öffnet defekte Freigaben mit Rückkehraktion', async ({ page, context, baseURL }) => {
  const links = ['https://photos.google.com/share/test', 'https://photos.app.goo.gl/test', 'https://goo.gl/photos/test']
  let providers = 0
  for (const link of links) await context.route(link, route => { providers++; return route.abort() })
  await page.goto(await encodeShare(highlighted(links), new URL(baseURL!), shareValidation))
  const selection = page.getByLabel('Geteilter Ort')
  for (let index = 0; index < links.length; index++) {
    await selection.selectOption(String(index))
    await expect(page.getByText('Vorschau durch Anbieter blockiert')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Direkt in neuem Tab öffnen' })).toHaveAttribute('href', links[index])
    await expect(page.locator('iframe')).toHaveCount(0)
  }
  expect(providers).toBe(0)
  await page.goto(baseURL! + '#share=9.AAAA')
  await expect(page.getByRole('heading', { name: 'Dieser Reiselink kann nicht geöffnet werden' })).toBeVisible()
  await page.getByRole('button', { name: 'Eigene Karte' }).click()
  await expect(page).toHaveURL(baseURL!)
  await expect(page.getByRole('combobox', { name: 'Land oder Gebiet suchen' })).toBeVisible()
})

test('verlangt nach einer parallelen Änderung einen neuen Importvergleich und eine erneute Bestätigung', async ({ page, context }) => {
  await page.goto('./')
  await land(page, 'Deutschland')
  await page.getByRole('button', { name: 'Backup', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Datensicherung' })
  const file = await exportBackup(page)
  await selectBackup(page, file)
  await dialog.getByRole('radio', { name: 'Überschreiben' }).check()
  const confirmation = dialog.getByRole('checkbox', { name: 'Vorhandenes Reisebuch durch die Datei ersetzen' })
  await confirmation.check()
  const other = await context.newPage()
  await other.goto(page.url())
  await land(other, 'Frankreich')
  await other.getByRole('button', { name: 'Land als besucht markieren' }).click()
  await expect(other.getByTestId('world-count')).toHaveText('1 / 195')
  await page.bringToFront()
  await expect(dialog.getByRole('button', { name: 'Jetzt überschreiben' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Neu vergleichen' }).click()
  await expect(confirmation).not.toBeChecked()
  await dialog.getByRole('button', { name: 'Import abbrechen' }).click()
  const saved = JSON.parse((await exportBackup(page)).buffer.toString())
  expect(saved.state.countries[0]).toMatchObject({ countryId: 'FR', marked: true })
})

test('zeigt bei blockierter Zwischenablage einen markierten, kopierbaren Freigabelink', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: () => Promise.reject(new DOMException('Test blockiert Clipboard', 'NotAllowedError')),
    } })
  })
  await page.goto('./')
  await land(page, 'Vatikanstadt')
  await page.getByRole('button', { name: 'Landes-Highlight teilen' }).click()
  await page.getByRole('button', { name: 'Link kopieren' }).click()
  const field = page.getByLabel('Freigabelink manuell kopieren')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue(/#share=1\./)
  expect(await field.evaluate((input: HTMLInputElement) => input.selectionStart === 0 && input.selectionEnd === input.value.length)).toBe(true)
})
