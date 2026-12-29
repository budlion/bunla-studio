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

  async function add(accept, target = 1, lastBar = 4) {
    await reader.locator('#settings').click()
    await reader.locator('[data-option=add-study]').click()
    const dialog = reader.locator('.study-insert')
    const field = dialog.locator('input[type=number]')
    const submit = dialog.locator('button[type=submit]')
    assert.equal(await field.inputValue(), '1')
    assert.ok((await dialog.innerText()).includes('3–' + lastBar))
    if (!accept) {
      await studio.setViewportSize({ width: 320, height: 570 })
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
      await dialog.locator('.bar-step button').last().tap()
      assert.equal(await field.inputValue(), '2')
      await dialog.locator('.bar-step button').first().tap()
      assert.equal(await field.inputValue(), '1')
      for (const bad of ['0', '2.5', String(before.bars + 2)]) {
        await field.fill(bad)
        assert.ok(await submit.isDisabled())
      }
      await field.fill('3')
      await dialog.locator('.study-actions button').first().tap()
      await studio.setViewportSize({ width: 1200, height: 810 })
    } else {
      await field.fill(String(target))
      if (target > before.bars) assert.match(await dialog.innerText(), /延长|Extend/)
      if (process.env.QA && target === 3) await dialog.screenshot({
        path: path.join(process.env.QA, 'Study-Insert.png'), animations: 'disabled',
      })
      await submit.click()
    }
    await dialog.waitFor({ state: 'hidden' })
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

  // Extend the original two-bar loop. The hosted link opens the new range
  // paused, even though Studio has already bookmarked the shorter passage.
  await play.bringToFront()
  for (const selector of ['.study-share .rp-icon', '#loop', '[data-option=loop-range]']) await tap(selector)
  assert.equal(await source.locator('#loop-a').inputValue(), '3')
  assert.equal(await source.locator('#loop-b').inputValue(), '4')
  await source.locator('#loop-b').fill('8')
  await tap('.loop-range button[type=submit]')
  await tap('#settings')
  await tap('[data-option=share-study]')
  const longCode = await sheet.locator('input').inputValue()
  assert.equal(longCode, 'BP1.twinkle.G3.6.75')
  const [linked] = await Promise.all([context.waitForEvent('page'), tap('.study-share a')])
  const linkedReader = linked.locator('#bunla-live-score')
  await linkedReader.locator('[data-repertoire=twinkle]').waitFor()
  assert.equal(new URL(linked.url()).hash, '')
  assert.match(await linkedReader.locator('#loop').getAttribute('aria-label'), /3–8/)
  assert.equal(await linkedReader.locator('#bed').getAttribute('data-kind'), 'guitar')
  assert.equal(await linkedReader.locator('#pace span').textContent(), '78 BPM')
  assert.match(await linkedReader.locator('#toggle').getAttribute('aria-label'), /示范|demonstration/)
  assert.deepEqual(await snapshot(linked), before)
  await linked.close()
  await studio.bringToFront()

  // Manual entry is also the offline path on Apple devices.
  await context.setOffline(true)
  async function paste(value = code) {
    await studio.locator('[data-act="live-score"]').first().click()
    await reader.locator('#library').click()
    if (process.env.QA) await reader.locator('.repertoire').screenshot({
      path: path.join(process.env.QA, 'Studio-Resume.png'), animations: 'disabled',
    })
    const search = reader.locator('.rp-input')
    for (const invalid of ['BP1.unknown.G3.2.75', 'BP1.twinkle.G3.23.75', 'BP1.m1741.P3.1.100']) {
      await search.fill(invalid)
      assert.equal(await reader.locator('[data-work]').count(), 0)
    }
    await search.fill(value)
    await reader.locator('[data-work=twinkle]').click()
    await reader.locator('[data-repertoire=twinkle]').waitFor()
  }
  const clock = studio.locator('#clock')
  await studio.locator('[data-act="bar:' + (before.bars - 1) + '"]').first().click()
  const previous = await clock.innerText()
  await paste()
  await add(false)
  assert.deepEqual(await snapshot(studio), before)
  await add(true, 3)
  await reader.waitFor({ state: 'hidden' })
  const placed = await snapshot(studio)
  assert.equal(await clock.innerText(), '03.1.1')
  assert.deepEqual(placed.tracks.slice(0, -1), before.tracks)
  assert.deepEqual(placed.tracks.at(-1).notes, notes.map(n => ({ ...n, start: n.start + 8 })))
  async function undo() {
    await studio.locator('[data-act=undo]').first().click()
    assert.deepEqual(await snapshot(studio), before)
    assert.equal(await clock.innerText(), previous)
  }
  await undo()
  await studio.locator('[data-act=redo]').first().click()
  assert.deepEqual(await snapshot(studio), placed)
  await undo()
  await paste()
  await add(true, before.bars + 1)
  await reader.waitFor({ state: 'hidden' })
  const extended = await snapshot(studio)
  // Two 2/4 source bars occupy exactly one 4/4 project bar.
  assert.equal(extended.bars, before.bars + 1)
  assert.equal(extended.tracks.at(-1).notes[0].start, before.bars * 4)
  await undo()

  await paste(longCode)
  assert.match(await reader.locator('#loop').getAttribute('aria-label'), /3–8/)
  await add(false, 1, 8)
  assert.deepEqual(await snapshot(studio), before)
  await add(true, before.bars + 1, 8)
  await reader.waitFor({ state: 'hidden' })
  const longer = await snapshot(studio)
  assert.equal(longer.bars, before.bars + 3)
  const passage = longer.tracks.at(-1).notes
  assert.equal(passage[0].start, before.bars * 4)
  assert.equal(passage.at(-1).start + passage.at(-1).duration, longer.bars * 4)
  assert.deepEqual(longer.tracks.slice(0, -1), before.tracks)
  await undo()

  await paste()
  await context.setOffline(false)
  const other = await context.newPage()
  await other.goto(origin + '/studio/?lang=en')
  await other.locator('#title').click()
  await other.locator('#name').fill('Other tab ahead')
  await other.locator('[data-act=rename]').click()
  const latest = await snapshot(other)
  assert.equal(latest.title, 'Other tab ahead')
  await studio.bringToFront()
  await add(true)
  await reader.locator('#msg').filter({ hasText: /Another tab|其他页面/ }).waitFor()
  assert.ok(await reader.isVisible())
  assert.deepEqual(await snapshot(other), latest)
  assert.deepEqual(errors, [])
  console.log('PASS Play → Studio, offline placement, cancellation, extension, undo, redo and stale tab refusal')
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
