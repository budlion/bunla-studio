// node website/checks/score-correction.cjs. All responses come from this checkout.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')

async function check(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(4500)
  const origin = 'https://bunla.test/'
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url === origin) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="live-score.css" media="not all">' +
      ['live-score-follow', 'live-score-repertoire', 'live-score'].map(name =>
        '<script src="' + name + '.js"></script>').join('') + '<body></body>' })
    if (!url.startsWith(origin + 'live-score')) return route.abort()
    return route.fulfill({ path: path.resolve(__dirname, '../studio', new URL(url).pathname.slice(1)) })
  })
  await page.goto(origin)
  await page.context().setOffline(true)
  const reader = page.locator('#bunla-live-score')
  const get = selector => reader.locator(selector)
  const tap = selector => get(selector).tap()
  const data = {
    bpm: 80, title: 'Imported', tracks: [
      { name: 'Part', notes: [{ pitch: 60, start: 0, duration: 1, velocity: 91 },
         { pitch: 66, start: 0, duration: 1, velocity: 42 }, { pitch: 64, start: 2, duration: 1, velocity: 76 }] },
    ],
  }
  const original = Buffer.from(JSON.stringify(data))
  for (const product of ['Studio', 'Play']) {
    await page.setViewportSize(product === 'Studio' ? { width: 1024, height: 768 } : { width: 390, height: 765 })
    await page.evaluate(product => {
      window.received = null
      globalThis.reader = BunlaLiveScore.open({ lang: 'en', product,
        studyPlacement: product === 'Studio' ? () => ({ bars: 3, limit: 64, span: 1, solo: true }) : undefined,
        addTrack: async (part, score, destination) => {
        window.destination = destination
        window.received = part.notes
        return false
      } })
    }, product)
    await get('#file').setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: original })
    await tap('#settings')
    await tap('[data-option="edit-score"]')
    const tool = id => tap('[data-edit="'+id+'"]')
    const selected = () => get('.score-edit output').textContent()
    assert.match(await selected(), /C4/)
    await tool('later')
    await tool('down')
    assert.match(await selected(), /F4/)
    await tool('shorter')
    if (process.env.QA) await page.screenshot({ path: path.join(process.env.QA, 'score-edit-' + product + '.png') })
    await tool('rest')
    await page.keyboard.press('Control+z')
    assert.match(await selected(), /F4.*0.5/)
    await tool('earlier')
    await page.keyboard.press('ArrowUp')
    await tool('done')
    await tap('#settings')
    await tap('[data-option="add-track"]')
    if (product === 'Studio') {
      const sheet = get('.study-insert')
      assert.match(await sheet.innerText(), /solo/)
      await sheet.locator('.study-actions button').first().tap()
      await sheet.waitFor({ state: 'detached' })
      assert.equal(await page.evaluate(() => window.received), null)
      await tap('#settings')
      await tap('[data-option="add-track"]')
      await sheet.locator('input').fill('4')
      await sheet.locator('button[type=submit]').tap()
      await sheet.waitFor({ state: 'detached' })
      assert.equal(await page.evaluate(() => window.destination), 4)
    }
    const result = await page.evaluate(() => window.received)
    assert.deepEqual(result, [{...data.tracks[0].notes[0], pitch:61},
      {...data.tracks[0].notes[1], pitch:65, duration:0.5}, data.tracks[0].notes[2]])
    await tap('#back')
    await tap('.score-discard button:first-of-type')
    await get('.score-discard').waitFor({state:'detached'})
    await tap('#back')
    await tap('.score-discard button:last-of-type')
    await reader.waitFor({state:'detached'})
    assert.deepEqual(JSON.parse(original), data)
  }
  await page.setViewportSize({ width: 820, height: 740 })
  await page.evaluate(() => {
    window.received = null
    BunlaLiveScore.open({ lang: 'en', product: 'Studio',
      addTrack: async part => { window.received = part.name; return false },
      addStudy: async () => { window.received = 'study'; return false },
      parseFile: file => file.name === 'delayed.json'
        ? new Promise(resolve => { window.readDone = () => file.text().then(text => resolve(JSON.parse(text))) })
        : null,
    })
  })
  const multi = { ...data, tracks: [...data.tracks, { ...data.tracks[0], name: 'Other' }] }
  await get('#file').setInputFiles({ name: 'two.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(multi)) })
  await tap('#settings')
  await tap('[data-option=edit-score]')
  await get('#file').setInputFiles({ name: 'delayed.json', mimeType: 'application/json', buffer: original })
  await page.waitForFunction(() => !!window.readDone)
  await tap('[data-edit=up]')
  await page.evaluate(() => window.readDone())
  await get('.voice').nth(1).tap()
  await tap('#settings')
  await tap('[data-option=add-track]')
  await tap('.score-discard button:first-of-type')
  assert.equal(await page.evaluate(() => window.received), null)
  await tap('#settings')
  await tap('[data-option=library]')
  await tap('[data-work=twinkle]')
  await tap('#settings')
  await tap('[data-option=add-study]')
  await tap('.score-discard button:first-of-type')
  assert.equal(await page.evaluate(() => window.received), null)
  await tap('#back')
  await get('.voice').nth(0).tap()
  await tap('#settings')
  await tap('[data-option=edit-score]')
  assert.match(await get('.score-edit output').textContent(), /C[♯#]4/)
  await tap('[data-edit=undo]')
  await tap('#back')
  await reader.waitFor({state:'detached'})
  assert.deepEqual(errors, [])
}
async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    const page = await browser.newPage({ hasTouch: true, serviceWorkers: 'block' })
    await check(page)
    console.log('PASS offline chord corrections, rests, undo, preview, handoff and discard')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
