// Local responses only. Exercise both hosts against a real, pre-existing Web draft.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const root = path.resolve(__dirname, '..')
const origin = 'https://bunla.test'

async function snapshot(page) {
  await page.waitForFunction(() => /Saved locally|已存于本机/.test(document.querySelector('#saved')?.textContent))
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('bunla.studio.web')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const draft = db.transaction('pieces').objectStore('pieces').get('draft')
      draft.onerror = () => reject(draft.error)
      draft.onsuccess = () => resolve(draft.result.score)
      db.close()
    }
  }))
}

async function check(context) {
  context.setDefaultTimeout(6500)
  const errors = []
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    const file = path.resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''))
    if (url.origin !== origin || !file.startsWith(root + path.sep) ||
        !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort()
    return route.fulfill({ path: file })
  })
  const play = await context.newPage()
  await play.goto(origin + '/studio/?lang=en')
  await play.locator('#title').click()
  await play.locator('#name').fill('Local rehearsal')
  await play.locator('[data-act=rename]').click()
  const before = await snapshot(play)
  assert.equal(before.title, 'Local rehearsal')

  await play.goto(origin + '/play/?lang=zh')
  await play.locator('#showLiveScore').tap()
  const source = play.locator('#bunla-live-score')
  const tap = selector => source.locator(selector).tap()
  for (const selector of ['#open-library', '[data-work="twinkle"]', '#instrument',
    '[data-option=guitar]', '#next', '#next', '#pace']) await tap(selector)
  await source.locator('#popup button').filter({ hasText: '0.75×' }).tap()
  for (const selector of ['#loop', '[data-option="loop-2"]', '#settings', '[data-option=share-study]']) await tap(selector)
  const code = await source.locator('.study-share input').inputValue()
  assert.equal(code, 'BP1.twinkle.G3.2.75')
  const sheet = source.locator('.study-share')
  for (const width of [320, 1200]) {
    await play.setViewportSize({ width, height: 810 })
    assert.ok(await sheet.evaluate(el => el.offsetHeight < 390 && el.scrollWidth <= el.clientWidth))
  }
  if (process.env.QA) await source.locator('.study-share').screenshot({
    path: path.join(process.env.QA, 'Play-Transfer.png'), animations: 'disabled',
  })
  const [studio] = await Promise.all([context.waitForEvent('page'), tap('.study-share a')])
  const reader = studio.locator('#bunla-live-score')
  await reader.locator('[data-repertoire=twinkle]').waitFor()
  assert.equal(new URL(studio.url()).hash, '')
  assert.deepEqual(await snapshot(studio), before)

  async function add(accept) {
    await reader.locator('#settings').click()
    const dialog = studio.waitForEvent('dialog').then(async d => {
      const message = d.message()
      await (accept ? d.accept() : d.dismiss())
      assert.equal(d.type(), 'confirm')
      assert.match(message, /3–4/)
    })
    await Promise.all([dialog, reader.locator('[data-option=add-study]').click()])
  }
  await add(false)
  assert.ok(await reader.isVisible())
  assert.deepEqual(await snapshot(studio), before)
  await add(true)
  await reader.waitFor({ state: 'hidden' })
  const after = await snapshot(studio)
  assert.deepEqual(after.tracks.slice(0, -1), before.tracks)
  assert.equal(after.bpm, before.bpm)
  assert.equal(after.tracks.at(-1).voice, 'guitar')
  const notes = after.tracks.at(-1).notes
  assert.ok(notes.length && notes[0].start === 0 && notes.at(-1).start + notes.at(-1).duration <= 8)
  await studio.locator('[data-act=undo]').first().click()
  assert.deepEqual(await snapshot(studio), before)

  // Manual entry is also the offline path on Apple devices.
  await context.setOffline(true)
  await studio.locator('[data-act="live-score"]').first().click()
  await reader.locator('#library').click()
  if (process.env.QA) await reader.locator('.repertoire').screenshot({
    path: path.join(process.env.QA, 'Studio-Resume.png'), animations: 'disabled',
  })
  const search = reader.locator('.rp-input')
  await search.fill('BP1.unknown.G3.2.75')
  assert.equal(await reader.locator('[data-work]').count(), 0)
  await search.fill(code)
  await reader.locator('[data-work=twinkle]').click()
  await reader.locator('[data-repertoire=twinkle]').waitFor()
  await add(false)
  assert.deepEqual(await snapshot(studio), before)
  assert.deepEqual(errors, [])
  console.log('PASS Play → Studio, practice code, offline paste, cancellation, track transfer and undo')
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    await check(await browser.newContext({ viewport: { width: 1200, height: 810 }, hasTouch: true, serviceWorkers: 'block' }))
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
